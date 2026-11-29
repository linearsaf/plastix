import { type Attribution, checkLicense, computeLinePrice, type PricingParams } from '@plastix/core';
import {
  catalogItems,
  catalogItemTags,
  categories,
  type Database,
  filaments,
  licenses,
  materials,
  modelFiles,
  printerNozzles,
  printers,
  qualityPresets,
  searchMissLogs,
  sliceResults,
  tags,
} from '@plastix/db';
import { CURATED_PRESLICE } from '@plastix/queue';
import {
  buildCatalogDocument,
  type CatalogSearchDocument,
  type CatalogSearchParams,
  type CatalogSortMode,
  type MeiliClient,
  searchCatalog,
} from '@plastix/search';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { revalidateTag, unstable_cache } from 'next/cache';
import { z } from 'zod';
import { getDb } from '@/lib/auth/server.ts';
import { CUSTOMER_NOZZLE_MM } from './cart.ts';
import { estimateCatalogShipDate } from './eta.ts';
import { filamentOffered } from './filament-stock.ts';
import { latestPricingConfig } from './price.ts';

export interface CategoryNode {
  id: string;
  name: string;
  nameEn: string | null;
  slug: string;
  parentId: string | null;
  children: CategoryNode[];
}

export type LibrarySortKey = 'relevansi' | 'populer' | 'terbaru' | 'harga_asc' | 'harga_desc';

export interface LibraryQuery {
  q?: string | undefined;
  kategori?: string | undefined;
  material?: string | undefined;
  hargaMin?: number | undefined;
  hargaMax?: number | undefined;
  maksJam?: number | undefined;
  ukuran?: 'S' | 'M' | 'L' | undefined;
  skala?: boolean | undefined;
  support?: boolean | undefined;
  rakitan?: 'SINGLE_PART' | 'MULTI_PART' | undefined;
  fungsi?: 'FUNCTIONAL' | 'DECORATIVE' | undefined;
  sumber?: 'SAF_OWNED' | 'COMMUNITY' | undefined;
  lisensi?: 'SAF_OWNED' | 'CC0' | 'CC_BY' | undefined;
  urut: LibrarySortKey;
  halaman: number;
  batas: number;
}

const SORT_MAP: Record<LibrarySortKey, CatalogSortMode> = {
  relevansi: 'relevance',
  populer: 'popular',
  terbaru: 'newest',
  harga_asc: 'price_asc',
  harga_desc: 'price_desc',
};

const boolParam = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1')
  .optional();

const rawLibrarySchema = z.object({
  q: z.string().trim().max(120).optional(),
  kategori: z.string().trim().max(80).optional(),
  material: z.string().trim().max(20).optional(),
  hargaMin: z.coerce.number().int().min(0).optional(),
  hargaMax: z.coerce.number().int().min(0).optional(),
  maksJam: z.coerce.number().min(0.5).max(200).optional(),
  ukuran: z.enum(['S', 'M', 'L']).optional(),
  skala: boolParam,
  support: boolParam,
  rakitan: z.enum(['SINGLE_PART', 'MULTI_PART']).optional(),
  fungsi: z.enum(['FUNCTIONAL', 'DECORATIVE']).optional(),
  sumber: z.enum(['SAF_OWNED', 'COMMUNITY']).optional(),
  lisensi: z.enum(['SAF_OWNED', 'CC0', 'CC_BY']).optional(),
  urut: z.enum(['relevansi', 'populer', 'terbaru', 'harga_asc', 'harga_desc']).default('populer'),
  halaman: z.coerce.number().int().min(1).max(100).default(1),
  batas: z.coerce.number().int().min(1).max(48).default(18),
});

function pickFirst(value: string | string[] | null | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

export function parseLibraryParams(
  raw: URLSearchParams | Record<string, string | string[] | undefined>,
): LibraryQuery {
  const get = (key: string): string | undefined =>
    raw instanceof URLSearchParams ? pickFirst(raw.get(key)) : pickFirst(raw[key]);

  const parsed = rawLibrarySchema.safeParse({
    q: get('q'),
    kategori: get('kategori'),
    material: get('material')?.toUpperCase(),
    hargaMin: get('hargaMin'),
    hargaMax: get('hargaMax'),
    maksJam: get('maksJam'),
    ukuran: get('ukuran')?.toUpperCase(),
    skala: get('skala'),
    support: get('support'),
    rakitan: get('rakitan')?.toUpperCase(),
    fungsi: get('fungsi')?.toUpperCase(),
    sumber: get('sumber')?.toUpperCase(),
    lisensi: get('lisensi')?.toUpperCase(),
    urut: get('urut') ?? (get('q') ? 'relevansi' : 'populer'),
    halaman: get('halaman'),
    batas: get('batas'),
  });
  if (!parsed.success) {
    return { urut: 'populer', halaman: 1, batas: 18 };
  }
  return parsed.data;
}

export async function listCategoriesTree(db: Database): Promise<CategoryNode[]> {
  const rows = await db
    .select({
      id: categories.id,
      name: categories.name,
      nameEn: categories.nameEn,
      slug: categories.slug,
      parentId: categories.parentId,
    })
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.name));

  const byId = new Map<string, CategoryNode>();
  for (const r of rows) byId.set(r.id, { ...r, children: [] });

  const roots: CategoryNode[] = [];
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId)?.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export const getCachedCategoriesTree = unstable_cache(
  async () => listCategoriesTree(getDb()),
  ['categories-tree'],
  { tags: ['categories'], revalidate: 300 },
);

export function revalidateCatalog(slug?: string): void {
  try {
    revalidateTag('catalog', 'max');
    revalidateTag('categories', 'max');
    if (slug) revalidateTag(`catalog:${slug}`, 'max');
  } catch {
    // Revalidation API is inactive outside Next.js server requests (e.g. unit tests / worker).
  }
}

export function normalizeSearchQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export async function logSearchMiss(db: Database, rawQuery: string): Promise<void> {
  const normalized = normalizeSearchQuery(rawQuery);
  if (normalized.length < 2) return;
  await db
    .insert(searchMissLogs)
    .values({ normalizedQuery: normalized, hitCount: 1, lastSearchedAt: new Date() })
    .onConflictDoUpdate({
      target: searchMissLogs.normalizedQuery,
      set: {
        hitCount: sql`${searchMissLogs.hitCount} + 1`,
        lastSearchedAt: new Date(),
      },
    });
}

function hasSecondaryFilter(params: LibraryQuery): boolean {
  return Boolean(
    params.kategori ||
      params.material ||
      params.hargaMin !== undefined ||
      params.hargaMax !== undefined ||
      params.maksJam !== undefined ||
      params.ukuran ||
      params.skala !== undefined ||
      params.support !== undefined ||
      params.rakitan ||
      params.fungsi ||
      params.sumber ||
      params.lisensi,
  );
}

function toSearchParams(params: LibraryQuery): CatalogSearchParams {
  return {
    q: params.q,
    category: params.kategori,
    material: params.material,
    minPrice: params.hargaMin,
    maxPrice: params.hargaMax,
    maxPrintHours: params.maksJam,
    sizeClass: params.ukuran,
    isScalable: params.skala,
    needsSupport: params.support,
    assemblyType: params.rakitan,
    purpose: params.fungsi,
    designSource: params.sumber,
    licenseType: params.lisensi,
    sort: SORT_MAP[params.urut],
    page: params.halaman,
    limit: params.batas,
  };
}

function matchesParams(doc: CatalogSearchDocument, params: LibraryQuery): boolean {
  if (params.q) {
    const q = normalizeSearchQuery(params.q);
    const haystack = [doc.title, doc.titleEn ?? '', doc.description, ...doc.tags, ...doc.categoryNames]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  if (params.kategori && !doc.categorySlugs.includes(params.kategori)) return false;
  if (params.material && !doc.recommendedMaterials.includes(params.material.toUpperCase())) return false;
  if (params.hargaMin !== undefined && doc.minPriceIdr < params.hargaMin) return false;
  if (params.hargaMax !== undefined && doc.minPriceIdr > params.hargaMax) return false;
  if (params.maksJam !== undefined && doc.minPrintTimeSec > params.maksJam * 3600) return false;
  if (params.ukuran && doc.sizeClass !== params.ukuran) return false;
  if (params.skala !== undefined && doc.isScalable !== params.skala) return false;
  if (params.support !== undefined && doc.needsSupport !== params.support) return false;
  if (params.rakitan && doc.assemblyType !== params.rakitan) return false;
  if (params.fungsi && doc.purpose !== params.fungsi) return false;
  if (params.sumber && doc.designSource !== params.sumber) return false;
  if (params.lisensi && doc.licenseType !== params.lisensi) return false;
  return true;
}

function sortDocs(docs: CatalogSearchDocument[], urut: LibrarySortKey): CatalogSearchDocument[] {
  const copy = [...docs];
  switch (urut) {
    case 'harga_asc':
      return copy.sort((a, b) => a.minPriceIdr - b.minPriceIdr);
    case 'harga_desc':
      return copy.sort((a, b) => b.minPriceIdr - a.minPriceIdr);
    case 'terbaru':
      return copy.sort((a, b) => b.createdAtTs - a.createdAtTs);
    default:
      return copy.sort((a, b) => b.popularityScore - a.popularityScore || b.createdAtTs - a.createdAtTs);
  }
}

function computeFacets(docs: readonly CatalogSearchDocument[]): Record<string, Record<string, number>> {
  const facets: Record<string, Record<string, number>> = {
    categorySlugs: {},
    recommendedMaterials: {},
    sizeClass: {},
    purpose: {},
    designSource: {},
    licenseType: {},
  };
  const inc = (bucket: string, key: string) => {
    const target = facets[bucket];
    if (!target) return;
    target[key] = (target[key] ?? 0) + 1;
  };
  for (const doc of docs) {
    for (const c of doc.categorySlugs) inc('categorySlugs', c);
    for (const m of doc.recommendedMaterials) inc('recommendedMaterials', m);
    inc('sizeClass', doc.sizeClass);
    inc('purpose', doc.purpose);
    inc('designSource', doc.designSource);
    inc('licenseType', doc.licenseType);
  }
  return facets;
}

async function queryLibrarySqlFallback(
  db: Database,
  params: LibraryQuery,
): Promise<{
  items: CatalogSearchDocument[];
  total: number;
  facets: Record<string, Record<string, number>>;
}> {
  const published = await db
    .select({ id: catalogItems.id })
    .from(catalogItems)
    .where(eq(catalogItems.status, 'PUBLISHED'));

  const docs: CatalogSearchDocument[] = [];
  for (const row of published) {
    const doc = await buildCatalogDocument(db, row.id);
    if (doc) docs.push(doc);
  }
  const matched = sortDocs(
    docs.filter((doc) => matchesParams(doc, params)),
    params.urut,
  );
  const start = (params.halaman - 1) * params.batas;
  return {
    items: matched.slice(start, start + params.batas),
    total: matched.length,
    facets: computeFacets(matched),
  };
}

export interface LibraryListResult {
  items: CatalogSearchDocument[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
  facets: Record<string, Record<string, number>>;
  provisional: boolean;
}

export async function queryLibrary(
  db: Database,
  client: MeiliClient | null,
  params: LibraryQuery,
): Promise<LibraryListResult> {
  const config = await latestPricingConfig(db);
  let items: CatalogSearchDocument[] = [];
  let total = 0;
  let facets: Record<string, Record<string, number>> = {};

  let usedMeili = false;
  if (client) {
    try {
      const res = await searchCatalog(client, toSearchParams(params));
      items = res.hits;
      total = res.total;
      facets = res.facets;
      usedMeili = true;
    } catch {
      usedMeili = false;
    }
  }

  if (!usedMeili) {
    const fallback = await queryLibrarySqlFallback(db, params);
    items = fallback.items;
    total = fallback.total;
    facets = fallback.facets;
  }

  if (params.q && normalizeSearchQuery(params.q).length >= 2 && total === 0 && !hasSecondaryFilter(params)) {
    await logSearchMiss(db, params.q);
  }

  return {
    items,
    total,
    page: params.halaman,
    limit: params.batas,
    hasMore: params.halaman * params.batas < total,
    facets,
    provisional: !config.isConfigured,
  };
}

export interface ProductFilamentOption {
  id: string;
  slug: string;
  colorName: string;
  colorHex: string;
  finish: 'matte' | 'silk' | 'metallic';
  translucent: boolean;
  pricePerKgIdr: number;
}

export interface ProductSliceOption {
  materialCode: string;
  materialName: string;
  supportsMultiColor: boolean;
  presetCode: string;
  presetName: string;
  layerHeightMm: number;
  infillPercent: number;
  weightG: number;
  slotCount: number;
  slotWeightsG: number[];
  printTimeSeconds: number;
  cheapestPriceIdr: number;
  timeCorrectionFactor: number;
  filaments: ProductFilamentOption[];
}

export interface CatalogProductDetail {
  id: string;
  slug: string;
  title: string;
  titleEn: string | null;
  description: string;
  descriptionEn: string | null;
  photos: string[];
  previewStorageKey: string | null;
  dimensionsMm: [number, number, number] | null;
  sizeClass: 'S' | 'M' | 'L';
  isScalable: boolean;
  minScalePct: number;
  maxScalePct: number;
  needsSupport: boolean;
  assemblyType: 'SINGLE_PART' | 'MULTI_PART';
  purpose: 'FUNCTIONAL' | 'DECORATIVE';
  designSource: 'SAF_OWNED' | 'COMMUNITY';
  licenseType: 'SAF_OWNED' | 'CC0' | 'CC_BY';
  attribution: Attribution | null;
  categories: Array<{ name: string; nameEn: string | null; slug: string }>;
  tags: string[];
  estimatedShipDate: string;
  provisional: boolean;
  pricingParams: Omit<PricingParams, 'materialPricePerKg' | 'timeCorrectionFactor'>;
  combinations: ProductSliceOption[];
}

export async function getPublishedCatalogItem(
  db: Database,
  slug: string,
): Promise<CatalogProductDetail | null> {
  const [item] = await db
    .select()
    .from(catalogItems)
    .where(and(eq(catalogItems.slug, slug), eq(catalogItems.status, 'PUBLISHED')))
    .limit(1);
  if (!item) return null;

  const [model] = await db.select().from(modelFiles).where(eq(modelFiles.id, item.modelFileId)).limit(1);
  const [license] = await db.select().from(licenses).where(eq(licenses.id, item.licenseId)).limit(1);
  if (!model || !license) return null;

  const config = await latestPricingConfig(db);
  const catIds = [item.primaryCategoryId, ...(item.secondaryCategoryId ? [item.secondaryCategoryId] : [])];
  const catRows = await db
    .select({ id: categories.id, name: categories.name, nameEn: categories.nameEn, slug: categories.slug })
    .from(categories)
    .where(inArray(categories.id, catIds));

  const itemTags = await db
    .select({ name: tags.name })
    .from(catalogItemTags)
    .innerJoin(tags, eq(tags.id, catalogItemTags.tagId))
    .where(eq(catalogItemTags.catalogItemId, item.id));

  const sliceRows = await db
    .select({
      weightG: sliceResults.filamentWeightG,
      slotCount: sliceResults.slotCount,
      slotWeightsJson: sliceResults.slotWeightsJson,
      printTimeSeconds: sliceResults.printTimeSeconds,
      materialId: materials.id,
      materialCode: materials.code,
      materialName: materials.name,
      supportsMultiColor: materials.supportsMultiColor,
      materialOrder: materials.sortOrder,
      presetId: qualityPresets.id,
      presetCode: qualityPresets.code,
      presetName: qualityPresets.name,
      layerHeightMm: qualityPresets.layerHeightMm,
      infillPercent: qualityPresets.infillPercent,
      presetOrder: qualityPresets.sortOrder,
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
    )
    .orderBy(asc(materials.sortOrder), asc(qualityPresets.sortOrder));

  const curatedPairs = new Set(CURATED_PRESLICE.map((c) => `${c.materialCode}:${c.presetCode}`));
  const validSlices = sliceRows.filter(
    (s) =>
      curatedPairs.has(`${s.materialCode}:${s.presetCode}`) &&
      item.allowedMaterialCodes.includes(s.materialCode) &&
      (item.allowedPresetIds.length === 0 || item.allowedPresetIds.includes(s.presetId)),
  );
  if (validSlices.length === 0) return null;

  const materialIds = Array.from(new Set(validSlices.map((s) => s.materialId)));
  const filamentRows = await db
    .select()
    .from(filaments)
    .where(and(inArray(filaments.materialId, materialIds), filamentOffered()))
    .orderBy(asc(filaments.pricePerKgIdr), asc(filaments.createdAt));

  const basePricingParams = {
    wasteFactor: config.wasteAndRiskPct,
    machineRatePerHour: config.machineRatePerHourIdr,
    postProcessPerUnit: config.postProcessingPerUnitIdr,
    setupPerLine: config.setupFeePerLineIdr,
    paymentFeeReservePct: config.paymentFeeReservePct,
    minLinePrice: config.minLinePriceIdr,
    roundingStepIdr: config.roundingStepIdr,
  };

  const combinations: ProductSliceOption[] = [];
  for (const s of validSlices) {
    const matFilaments = filamentRows
      .filter((f) => f.materialId === s.materialId)
      .map((f) => ({
        id: f.id,
        slug: f.slug,
        colorName: f.colorName,
        colorHex: f.colorHex,
        finish: f.finish,
        translucent: f.translucent,
        pricePerKgIdr: f.pricePerKgIdr,
      }));
    const cheapest = matFilaments[0];
    if (!cheapest) continue;
    const isMulti = s.slotCount > 1 && s.slotWeightsJson.length === s.slotCount;
    const cheapestPriceIdr = computeLinePrice(
      isMulti
        ? {
            weightGrams: s.weightG,
            slots: s.slotWeightsJson.map((w) => ({
              weightGrams: w,
              materialPricePerKg: cheapest.pricePerKgIdr,
            })),
            printSeconds: s.printTimeSeconds,
            quantity: 1,
          }
        : { weightGrams: s.weightG, printSeconds: s.printTimeSeconds, quantity: 1 },
      {
        ...basePricingParams,
        materialPricePerKg: cheapest.pricePerKgIdr,
        timeCorrectionFactor: s.timeCorrectionFactor,
      },
    );
    combinations.push({
      materialCode: s.materialCode,
      materialName: s.materialName,
      supportsMultiColor: s.supportsMultiColor,
      presetCode: s.presetCode,
      presetName: s.presetName,
      layerHeightMm: s.layerHeightMm,
      infillPercent: s.infillPercent,
      weightG: s.weightG,
      slotCount: s.slotCount,
      slotWeightsG: s.slotWeightsJson,
      printTimeSeconds: s.printTimeSeconds,
      cheapestPriceIdr,
      timeCorrectionFactor: s.timeCorrectionFactor,
      filaments: matFilaments,
    });
  }
  if (combinations.length === 0) return null;

  const minPrintTime = Math.min(...combinations.map((c) => c.printTimeSeconds));
  const estimatedShipDate = await estimateCatalogShipDate(db, minPrintTime);

  const licenseCheck = checkLicense({
    kind: license.type,
    ...(license.creatorName ? { creator: license.creatorName } : {}),
    ...(license.originalTitle ? { originalTitle: license.originalTitle } : {}),
    ...(license.sourceUrl ? { sourceUrl: license.sourceUrl } : {}),
    ...(license.licenseVersion ? { licenseVersion: license.licenseVersion } : {}),
    ...(license.capturedAt ? { retrievedAt: license.capturedAt.toISOString().slice(0, 10) } : {}),
    ...(license.proofStorageKey ? { proofKey: license.proofStorageKey } : {}),
    modified: license.isModified,
  });

  const orderedCats = catIds
    .map((id) => catRows.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const dimensionsMm: [number, number, number] | null =
    model.dimXMm !== null && model.dimYMm !== null && model.dimZMm !== null
      ? [model.dimXMm, model.dimYMm, model.dimZMm]
      : null;

  return {
    id: item.id,
    slug: item.slug,
    title: item.title,
    titleEn: item.titleEn,
    description: item.description,
    descriptionEn: item.descriptionEn,
    photos: item.photosJson,
    previewStorageKey: model.previewStorageKey,
    dimensionsMm,
    sizeClass: item.sizeClass,
    isScalable: item.isScalable,
    minScalePct: item.minScalePct,
    maxScalePct: item.maxScalePct,
    needsSupport: item.needsSupport,
    assemblyType: item.assemblyType,
    purpose: item.purpose,
    designSource: item.designSource,
    licenseType: license.type,
    attribution: licenseCheck.ok ? licenseCheck.attribution : null,
    categories: orderedCats.map(({ name, nameEn, slug: catSlug }) => ({ name, nameEn, slug: catSlug })),
    tags: itemTags.map((t) => t.name),
    estimatedShipDate,
    provisional: !config.isConfigured,
    pricingParams: basePricingParams,
    combinations,
  };
}
