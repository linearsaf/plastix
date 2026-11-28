import { computeLinePrice } from '@plastix/core';
import {
  catalogItems,
  catalogItemTags,
  categories,
  type Database,
  filaments,
  licenses,
  materials,
  pricingConfigs,
  printerNozzles,
  printers,
  qualityPresets,
  searchSynonyms,
  sliceResults,
  tags,
} from '@plastix/db';
import { CURATED_PRESLICE } from '@plastix/queue';
import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { Meilisearch } from 'meilisearch';
import {
  buildSynonymsMap,
  type CatalogSearchDocument,
  ensureCatalogIndex,
  indexCatalogDocuments,
  removeCatalogDocument,
} from './meilisearch.ts';

const CUSTOMER_NOZZLE_MM = 0.4;

/**
 * Builds the Meilisearch document for a single PUBLISHED catalog item using its real pre-sliced
 * curated combinations (ADR 0003) and current pricing config. Returns `null` when unpublished or
 * lacking any valid curated slice result.
 */
export async function buildCatalogDocument(
  db: Database,
  catalogItemId: string,
): Promise<CatalogSearchDocument | null> {
  const [item] = await db.select().from(catalogItems).where(eq(catalogItems.id, catalogItemId));
  if (item?.status !== 'PUBLISHED') return null;

  const [license] = await db.select().from(licenses).where(eq(licenses.id, item.licenseId));
  if (!license) return null;

  const [config] = await db
    .select()
    .from(pricingConfigs)
    .where(lte(pricingConfigs.effectiveFrom, sql`now()`))
    .orderBy(desc(pricingConfigs.effectiveFrom), desc(pricingConfigs.id))
    .limit(1);
  if (!config) return null;

  const catIds = [item.primaryCategoryId, ...(item.secondaryCategoryId ? [item.secondaryCategoryId] : [])];
  const catRows = await db.select().from(categories).where(inArray(categories.id, catIds));
  const parentIds = catRows.map((c) => c.parentId).filter((id): id is string => id !== null);
  const parentRows =
    parentIds.length > 0 ? await db.select().from(categories).where(inArray(categories.id, parentIds)) : [];

  const primaryCat = catRows.find((c) => c.id === item.primaryCategoryId);
  if (!primaryCat) return null;
  const secondaryCat = item.secondaryCategoryId
    ? catRows.find((c) => c.id === item.secondaryCategoryId)
    : undefined;

  const categorySlugs = Array.from(new Set([...catRows, ...parentRows].map((c) => c.slug)));
  const categoryNames = Array.from(
    new Set([...catRows, ...parentRows].flatMap((c) => (c.nameEn ? [c.name, c.nameEn] : [c.name]))),
  );

  const itemTags = await db
    .select({ name: tags.name })
    .from(catalogItemTags)
    .innerJoin(tags, eq(tags.id, catalogItemTags.tagId))
    .where(eq(catalogItemTags.catalogItemId, item.id));

  const sliceRows = await db
    .select({
      sliceId: sliceResults.id,
      weightG: sliceResults.filamentWeightG,
      slotCount: sliceResults.slotCount,
      slotWeightsJson: sliceResults.slotWeightsJson,
      printTimeSeconds: sliceResults.printTimeSeconds,
      materialId: sliceResults.materialId,
      materialCode: materials.code,
      presetId: qualityPresets.id,
      presetCode: qualityPresets.code,
      nozzleMm: printerNozzles.diameterMm,
      timeCorrectionFactor: printers.timeCorrectionFactor,
    })
    .from(sliceResults)
    .innerJoin(materials, eq(materials.id, sliceResults.materialId))
    .innerJoin(qualityPresets, eq(qualityPresets.id, sliceResults.presetId))
    .innerJoin(printerNozzles, eq(printerNozzles.id, sliceResults.nozzleId))
    .innerJoin(printers, eq(printers.id, sliceResults.printerId))
    .where(
      and(
        eq(sliceResults.modelFileId, item.modelFileId),
        eq(sliceResults.scaleFactorBp, 10_000),
        eq(sliceResults.orientationHash, 'auto'),
        eq(printerNozzles.diameterMm, CUSTOMER_NOZZLE_MM),
        eq(materials.isActive, true),
        eq(printers.status, 'ACTIVE'),
      ),
    );

  const curatedPairs = new Set(CURATED_PRESLICE.map((c) => `${c.materialCode}:${c.presetCode}`));
  const validSlices = sliceRows.filter(
    (s) =>
      curatedPairs.has(`${s.materialCode}:${s.presetCode}`) &&
      item.allowedMaterialCodes.includes(s.materialCode) &&
      (item.allowedPresetIds.length === 0 || item.allowedPresetIds.includes(s.presetId)),
  );
  if (validSlices.length === 0) return null;

  const materialIds = Array.from(new Set(validSlices.map((s) => s.materialId)));
  const activeFilaments = await db
    .select({ materialId: filaments.materialId, pricePerKgIdr: filaments.pricePerKgIdr })
    .from(filaments)
    .where(and(inArray(filaments.materialId, materialIds), eq(filaments.isActive, true)))
    .orderBy(asc(filaments.pricePerKgIdr));

  const cheapestByMaterial = new Map<string, number>();
  for (const row of activeFilaments) {
    if (!cheapestByMaterial.has(row.materialId)) {
      cheapestByMaterial.set(row.materialId, row.pricePerKgIdr);
    }
  }

  let minPriceIdr = Number.POSITIVE_INFINITY;
  let minPrintTimeSec = Number.POSITIVE_INFINITY;
  const availableMaterials = new Set<string>();
  const activeNozzles = new Set<number>();

  for (const s of validSlices) {
    const cheapestPrice = cheapestByMaterial.get(s.materialId);
    if (cheapestPrice === undefined) continue;
    availableMaterials.add(s.materialCode);
    activeNozzles.add(s.nozzleMm);
    const isMulti = s.slotCount > 1 && s.slotWeightsJson.length === s.slotCount;
    const price = computeLinePrice(
      isMulti
        ? {
            weightGrams: s.weightG,
            slots: s.slotWeightsJson.map((w) => ({ weightGrams: w, materialPricePerKg: cheapestPrice })),
            printSeconds: s.printTimeSeconds,
            quantity: 1,
          }
        : { weightGrams: s.weightG, printSeconds: s.printTimeSeconds, quantity: 1 },
      {
        materialPricePerKg: cheapestPrice,
        wasteFactor: config.wasteAndRiskPct,
        machineRatePerHour: config.machineRatePerHourIdr,
        timeCorrectionFactor: s.timeCorrectionFactor,
        postProcessPerUnit: config.postProcessingPerUnitIdr,
        setupPerLine: config.setupFeePerLineIdr,
        paymentFeeReservePct: config.paymentFeeReservePct,
        minLinePrice: config.minLinePriceIdr,
        roundingStepIdr: config.roundingStepIdr,
      },
    );
    if (price < minPriceIdr) minPriceIdr = price;
    if (s.printTimeSeconds < minPrintTimeSec) minPrintTimeSec = s.printTimeSeconds;
  }

  if (!Number.isFinite(minPriceIdr)) return null;

  return {
    id: item.id,
    title: item.title,
    titleEn: item.titleEn,
    slug: item.slug,
    description: item.description,
    descriptionEn: item.descriptionEn,
    primaryCategorySlug: primaryCat.slug,
    secondaryCategorySlug: secondaryCat?.slug ?? null,
    categorySlugs,
    categoryNames,
    tags: itemTags.map((t) => t.name),
    recommendedMaterials: [...availableMaterials],
    minPriceIdr,
    minPrintTimeSec,
    sizeClass: item.sizeClass,
    isScalable: item.isScalable,
    needsSupport: item.needsSupport,
    assemblyType: item.assemblyType,
    purpose: item.purpose,
    designSource: item.designSource,
    licenseType: license.type,
    activeNozzles: [...activeNozzles],
    thumbnailKey: item.photosJson[0] ?? null,
    popularityScore: item.popularityScore,
    createdAtTs: Math.floor((item.publishedAt ?? item.createdAt).getTime() / 1000),
  };
}

/** Syncs one catalog item into Meilisearch (indexes when published + curated-sliced, else deletes). */
export async function syncCatalogItem(
  db: Database,
  client: Meilisearch,
  catalogItemId: string,
): Promise<'indexed' | 'deleted'> {
  const doc = await buildCatalogDocument(db, catalogItemId);
  if (!doc) {
    await removeCatalogDocument(client, catalogItemId);
    return 'deleted';
  }
  await indexCatalogDocuments(client, [doc]);
  return 'indexed';
}

/** Ensures Meilisearch settings/synonyms from DB and indexes every published catalog item. */
export async function reindexCatalog(
  db: Database,
  client: Meilisearch,
): Promise<{ indexed: number; skipped: number }> {
  const dbSynonyms = await db.select().from(searchSynonyms);
  await ensureCatalogIndex(client, buildSynonymsMap(dbSynonyms));

  const published = await db
    .select({ id: catalogItems.id })
    .from(catalogItems)
    .where(eq(catalogItems.status, 'PUBLISHED'));

  const docs: CatalogSearchDocument[] = [];
  let skipped = 0;
  for (const row of published) {
    const doc = await buildCatalogDocument(db, row.id);
    if (doc) docs.push(doc);
    else skipped += 1;
  }
  if (docs.length > 0) {
    await indexCatalogDocuments(client, docs);
  }
  return { indexed: docs.length, skipped };
}
