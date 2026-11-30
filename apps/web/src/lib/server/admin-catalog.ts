import { createHash, randomUUID } from 'node:crypto';
import { checkLicense, type LicenseKind, parseBulkImportCsv, slugifyTitle } from '@plastix/core';
import {
  auditLogs,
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
import { CURATED_PRESLICE, enqueueSlice, type SliceQueue } from '@plastix/queue';
import { type MeiliClient, syncCatalogItem } from '@plastix/search';
import {
  buildCatalogPhotoKey,
  buildLicenseProofKey,
  buildUploadKey,
  type StorageDriver,
} from '@plastix/storage';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { unzipSync } from 'three/addons/libs/fflate.module.js';
import { z } from 'zod';
import { buildCatalogRenderKey, nextRenderIndex, placeRender } from '../catalog-render.ts';
import { CUSTOMER_NOZZLE_MM } from './cart.ts';
import { filamentOffered } from './filament-stock.ts';
import { type ProductFilamentOption, revalidateCatalog } from './library.ts';

const MAX_ZIP_ENTRIES = 500;
const MAX_ZIP_BYTES = 256 * 1024 * 1024;
const ALLOWED_MODEL_EXTS = new Set(['stl', '3mf', 'obj']);

export class CatalogPublishError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`Cannot publish catalog item: ${problems.join(', ')}`);
    this.problems = problems;
  }
}

export class AdminCatalogNotFoundError extends Error {}
export class AdminCatalogInputError extends Error {}

export interface AdminCatalogItemSummary {
  id: string;
  slug: string;
  title: string;
  titleEn: string | null;
  status: 'DRAFT' | 'REVIEW' | 'PUBLISHED' | 'ARCHIVED';
  primaryCategoryName: string;
  primaryCategorySlug: string;
  licenseType: LicenseKind;
  designSource: 'SAF_OWNED' | 'COMMUNITY';
  allowedMaterialCodes: string[];
  slicedCount: number;
  curatedTotal: number;
  ipCleared: boolean;
  noFoodSafeClaim: boolean;
  hasPreviewGlb: boolean;
  /** Storage key of the preview mesh a render is made from. */
  previewStorageKey: string | null;
  /** The colour a render is drawn in: the cheapest offered filament of the first allowed material (PLA first). */
  renderFilament: ProductFilamentOption | null;
  photoCount: number;
  updatedAt: string;
}

export interface CreateCatalogInput {
  title: string;
  titleEn?: string | null | undefined;
  slug?: string | undefined;
  description: string;
  descriptionEn?: string | null | undefined;
  primaryCategoryId: string;
  secondaryCategoryId?: string | null | undefined;
  tags?: string[] | undefined;
  allowedMaterialCodes: Array<'PLA' | 'PETG' | 'ABS' | 'ASA' | 'TPU'>;
  allowedPresetIds?: string[] | undefined;
  sizeClass?: 'S' | 'M' | 'L' | undefined;
  isScalable?: boolean | undefined;
  minScalePct?: number | undefined;
  maxScalePct?: number | undefined;
  needsSupport?: boolean | undefined;
  assemblyType?: 'SINGLE_PART' | 'MULTI_PART' | undefined;
  purpose?: 'FUNCTIONAL' | 'DECORATIVE' | undefined;
  designSource: 'SAF_OWNED' | 'COMMUNITY';
  license: {
    type: LicenseKind;
    creatorName?: string | null | undefined;
    originalTitle?: string | null | undefined;
    sourceUrl?: string | null | undefined;
    licenseVersion?: string | null | undefined;
    retrievedAt?: string | null | undefined;
    isModified?: boolean | undefined;
    modificationNotes?: string | null | undefined;
    proofFile?: { name: string; bytes: Uint8Array } | undefined;
  };
  modelFile: { name: string; bytes: Uint8Array };
  photos?: Array<{ name: string; bytes: Uint8Array }> | undefined;
  ipCleared?: boolean | undefined;
  noFoodSafeClaim?: boolean | undefined;
}

export const updateCatalogPatchSchema = z.object({
  title: z.string().trim().min(2).optional(),
  titleEn: z.string().trim().nullable().optional(),
  description: z.string().trim().min(3).optional(),
  descriptionEn: z.string().trim().nullable().optional(),
  primaryCategoryId: z.uuid().optional(),
  secondaryCategoryId: z.uuid().nullable().optional(),
  allowedMaterialCodes: z
    .array(z.enum(['PLA', 'PETG', 'ABS', 'ASA', 'TPU']))
    .min(1)
    .optional(),
  allowedPresetIds: z.array(z.uuid()).optional(),
  sizeClass: z.enum(['S', 'M', 'L']).optional(),
  isScalable: z.boolean().optional(),
  minScalePct: z.number().int().min(10).max(100).optional(),
  maxScalePct: z.number().int().min(100).max(500).optional(),
  needsSupport: z.boolean().optional(),
  assemblyType: z.enum(['SINGLE_PART', 'MULTI_PART']).optional(),
  purpose: z.enum(['FUNCTIONAL', 'DECORATIVE']).optional(),
  ipCleared: z.boolean().optional(),
  noFoodSafeClaim: z.boolean().optional(),
  status: z.enum(['DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED']).optional(),
  creatorName: z.string().trim().nullable().optional(),
  originalTitle: z.string().trim().nullable().optional(),
  sourceUrl: z.string().trim().nullable().optional(),
  licenseVersion: z.string().trim().nullable().optional(),
  retrievedAt: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  isModified: z.boolean().optional(),
  modificationNotes: z.string().trim().nullable().optional(),
});

function extOf(filename: string): string {
  return filename.toLowerCase().split('.').pop() ?? '';
}

async function enqueueItemPreslice(
  db: Database,
  queue: SliceQueue,
  modelFileId: string,
  allowedMaterialCodes: readonly string[],
  allowedPresetIds: readonly string[],
): Promise<string[]> {
  let presetCodes: string[] = [];
  if (allowedPresetIds.length > 0) {
    const presetRows = await db
      .select({ code: qualityPresets.code })
      .from(qualityPresets)
      .where(inArray(qualityPresets.id, allowedPresetIds));
    presetCodes = presetRows.map((p) => p.code);
  }
  const ids: string[] = [];
  for (const { materialCode, presetCode } of CURATED_PRESLICE) {
    if (!allowedMaterialCodes.includes(materialCode)) continue;
    if (presetCodes.length > 0 && !presetCodes.includes(presetCode)) continue;
    ids.push(
      await enqueueSlice(queue, {
        modelFileId,
        materialCode,
        presetCode,
        nozzleMm: CUSTOMER_NOZZLE_MM,
        scaleFactorBp: 10_000,
        rotationDeg: null,
        source: 'preslice',
      }),
    );
  }
  return ids;
}

function countExpectedCurated(
  allowedMaterials: readonly string[],
  allowedPresetIds: readonly string[],
  presetIdToCode: Map<string, string>,
): number {
  const allowedPresetCodes =
    allowedPresetIds.length > 0
      ? allowedPresetIds.map((id) => presetIdToCode.get(id)).filter((c): c is string => Boolean(c))
      : [];
  return CURATED_PRESLICE.filter(
    (pair) =>
      allowedMaterials.includes(pair.materialCode) &&
      (allowedPresetCodes.length === 0 || allowedPresetCodes.includes(pair.presetCode)),
  ).length;
}

/** PLA first (the catalog's baseline look), then the other allowed materials; cheapest colour in stock. */
function pickRenderFilament(
  allowedMaterialCodes: readonly string[],
  rows: ReadonlyArray<{ filament: typeof filaments.$inferSelect; materialCode: string }>,
): ProductFilamentOption | null {
  const order = [...allowedMaterialCodes].sort((a, b) => Number(b === 'PLA') - Number(a === 'PLA'));
  for (const code of order) {
    const row = rows.find((r) => r.materialCode === code);
    if (!row) continue;
    const f = row.filament;
    return {
      id: f.id,
      slug: f.slug,
      colorName: f.colorName,
      colorHex: f.colorHex,
      finish: f.finish,
      translucent: f.translucent,
      pricePerKgIdr: f.pricePerKgIdr,
    };
  }
  return null;
}

export async function listAdminCatalog(db: Database): Promise<AdminCatalogItemSummary[]> {
  const [itemRows, catRows, licRows, modelRows, presetRows, sliceRows, filamentRows] = await Promise.all([
    db.select().from(catalogItems).orderBy(desc(catalogItems.updatedAt), asc(catalogItems.title)),
    db.select({ id: categories.id, name: categories.name, slug: categories.slug }).from(categories),
    db.select({ id: licenses.id, type: licenses.type }).from(licenses),
    db.select({ id: modelFiles.id, previewStorageKey: modelFiles.previewStorageKey }).from(modelFiles),
    db
      .select({ id: qualityPresets.id, code: qualityPresets.code })
      .from(qualityPresets)
      .where(eq(qualityPresets.nozzleDiameterMm, CUSTOMER_NOZZLE_MM)),
    db
      .select({
        modelFileId: sliceResults.modelFileId,
        materialCode: materials.code,
        presetCode: qualityPresets.code,
      })
      .from(sliceResults)
      .innerJoin(materials, eq(materials.id, sliceResults.materialId))
      .innerJoin(qualityPresets, eq(qualityPresets.id, sliceResults.presetId))
      .innerJoin(printerNozzles, eq(printerNozzles.id, sliceResults.nozzleId))
      .innerJoin(printers, eq(printers.id, sliceResults.printerId))
      .where(
        and(
          eq(sliceResults.scaleFactorBp, 10_000),
          eq(sliceResults.orientationHash, 'auto'),
          eq(printerNozzles.diameterMm, CUSTOMER_NOZZLE_MM),
          eq(printers.status, 'ACTIVE'),
        ),
      ),
    db
      .select({ filament: filaments, materialCode: materials.code })
      .from(filaments)
      .innerJoin(materials, eq(materials.id, filaments.materialId))
      .where(filamentOffered())
      .orderBy(asc(filaments.pricePerKgIdr), asc(filaments.createdAt)),
  ]);

  const catMap = new Map(catRows.map((c) => [c.id, c]));
  const licMap = new Map(licRows.map((l) => [l.id, l.type]));
  const modelMap = new Map(modelRows.map((m) => [m.id, m]));
  const presetIdToCode = new Map(presetRows.map((p) => [p.id, p.code]));
  const curatedSet = new Set(CURATED_PRESLICE.map((c) => `${c.materialCode}:${c.presetCode}`));

  const slicesByModel = new Map<string, Set<string>>();
  for (const s of sliceRows) {
    const key = `${s.materialCode}:${s.presetCode}`;
    if (!curatedSet.has(key)) continue;
    const set = slicesByModel.get(s.modelFileId) ?? new Set<string>();
    set.add(key);
    slicesByModel.set(s.modelFileId, set);
  }

  return itemRows.map((item) => {
    const cat = catMap.get(item.primaryCategoryId);
    const model = modelMap.get(item.modelFileId);
    const curatedTotal = countExpectedCurated(
      item.allowedMaterialCodes,
      item.allowedPresetIds,
      presetIdToCode,
    );
    const modelSlices = slicesByModel.get(item.modelFileId) ?? new Set<string>();
    const allowedPresetCodes =
      item.allowedPresetIds.length > 0
        ? new Set(item.allowedPresetIds.map((id) => presetIdToCode.get(id)).filter(Boolean))
        : null;
    const slicedCount = [...modelSlices].filter((pair) => {
      const [mat, pre] = pair.split(':');
      return (
        Boolean(mat) &&
        Boolean(pre) &&
        item.allowedMaterialCodes.includes(mat as string) &&
        (allowedPresetCodes === null || allowedPresetCodes.has(pre))
      );
    }).length;

    return {
      id: item.id,
      slug: item.slug,
      title: item.title,
      titleEn: item.titleEn,
      status: item.status,
      primaryCategoryName: cat?.name ?? '-',
      primaryCategorySlug: cat?.slug ?? '',
      licenseType: licMap.get(item.licenseId) ?? 'SAF_OWNED',
      designSource: item.designSource,
      allowedMaterialCodes: item.allowedMaterialCodes,
      slicedCount,
      curatedTotal,
      ipCleared: item.ipCleared,
      noFoodSafeClaim: item.noFoodSafeClaim,
      hasPreviewGlb: Boolean(model?.previewStorageKey),
      previewStorageKey: model?.previewStorageKey ?? null,
      renderFilament: pickRenderFilament(item.allowedMaterialCodes, filamentRows),
      photoCount: item.photosJson.length,
      updatedAt: item.updatedAt.toISOString(),
    };
  });
}

async function uniqueSlug(db: Database, desired: string): Promise<string> {
  const base = slugifyTitle(desired) || `model-${Date.now()}`;
  let candidate = base;
  for (let i = 1; i <= 50; i += 1) {
    const [existing] = await db
      .select({ id: catalogItems.id })
      .from(catalogItems)
      .where(eq(catalogItems.slug, candidate))
      .limit(1);
    if (!existing) return candidate;
    candidate = `${base.slice(0, 72)}-${i + 1}`;
  }
  return `${base.slice(0, 64)}-${Date.now()}`;
}

export async function createCatalogItem(
  db: Database,
  storage: StorageDriver,
  queue: SliceQueue | null,
  actorId: string,
  input: CreateCatalogInput,
): Promise<{ id: string; slug: string; queuedSliceJobs: number }> {
  const ext = extOf(input.modelFile.name);
  if (!ALLOWED_MODEL_EXTS.has(ext)) {
    throw new AdminCatalogInputError('Format model harus .stl, .3mf, atau .obj.');
  }
  if (input.designSource === 'SAF_OWNED' && input.license.type !== 'SAF_OWNED') {
    throw new AdminCatalogInputError('Desain milik Saf wajib memakai lisensi SAF_OWNED.');
  }
  if (input.designSource === 'COMMUNITY' && input.license.type === 'SAF_OWNED') {
    throw new AdminCatalogInputError('Desain komunitas wajib memakai lisensi CC0 atau CC_BY.');
  }

  const slug = await uniqueSlug(db, input.slug?.trim() || input.title);
  const sha256 = createHash('sha256').update(input.modelFile.bytes).digest('hex');
  const modelKey = buildUploadKey(`catalog-${randomUUID()}`, ext);
  await storage.putObject({ key: modelKey, body: Buffer.from(input.modelFile.bytes) });

  const photoKeys: string[] = [];
  for (const [idx, photo] of (input.photos ?? []).entries()) {
    const photoExt = extOf(photo.name) || 'png';
    if (!['jpg', 'jpeg', 'png', 'webp'].includes(photoExt)) continue;
    const key = buildCatalogPhotoKey(slug, idx, photoExt);
    await storage.putObject({
      key,
      body: Buffer.from(photo.bytes),
      contentType: photoExt === 'png' ? 'image/png' : photoExt === 'webp' ? 'image/webp' : 'image/jpeg',
    });
    photoKeys.push(key);
  }

  let proofStorageKey: string | null = null;
  if (input.license.proofFile) {
    const proofExt = extOf(input.license.proofFile.name) || 'png';
    proofStorageKey = buildLicenseProofKey(randomUUID(), proofExt);
    await storage.putObject({ key: proofStorageKey, body: Buffer.from(input.license.proofFile.bytes) });
  }

  const created = await db.transaction(async (tx) => {
    const [model] = await tx
      .insert(modelFiles)
      .values({
        ownerId: actorId,
        originalFilename: input.modelFile.name,
        sha256,
        format: ext as 'stl' | '3mf' | 'obj',
        sizeBytes: input.modelFile.bytes.byteLength,
        storageKey: modelKey,
        sourceType: 'CATALOG',
      })
      .returning();
    if (!model) throw new Error('model_files insert failed');

    const [licenseRow] = await tx
      .insert(licenses)
      .values({
        type: input.license.type,
        creatorName: input.license.creatorName ?? null,
        originalTitle: input.license.originalTitle ?? null,
        sourceUrl: input.license.sourceUrl ?? null,
        licenseVersion: input.license.licenseVersion ?? null,
        capturedAt: input.license.retrievedAt ? new Date(`${input.license.retrievedAt}T00:00:00Z`) : null,
        proofStorageKey,
        isModified: input.license.isModified ?? false,
        modificationNotes: input.license.modificationNotes ?? null,
      })
      .returning();
    if (!licenseRow) throw new Error('licenses insert failed');

    const [item] = await tx
      .insert(catalogItems)
      .values({
        title: input.title.trim(),
        titleEn: input.titleEn?.trim() || null,
        slug,
        description: input.description.trim(),
        descriptionEn: input.descriptionEn?.trim() || null,
        primaryCategoryId: input.primaryCategoryId,
        secondaryCategoryId: input.secondaryCategoryId ?? null,
        modelFileId: model.id,
        licenseId: licenseRow.id,
        photosJson: photoKeys,
        allowedMaterialCodes: input.allowedMaterialCodes,
        allowedPresetIds: input.allowedPresetIds ?? [],
        sizeClass: input.sizeClass ?? 'M',
        isScalable: input.isScalable ?? true,
        minScalePct: input.minScalePct ?? 50,
        maxScalePct: input.maxScalePct ?? 150,
        needsSupport: input.needsSupport ?? false,
        assemblyType: input.assemblyType ?? 'SINGLE_PART',
        purpose: input.purpose ?? 'FUNCTIONAL',
        designSource: input.designSource,
        ipCleared: input.ipCleared ?? false,
        noFoodSafeClaim: input.noFoodSafeClaim ?? false,
        status: 'DRAFT',
      })
      .returning();
    if (!item) throw new Error('catalog_items insert failed');

    for (const rawTag of input.tags ?? []) {
      const cleanTag = rawTag.trim();
      const tagSlug = slugifyTitle(cleanTag);
      if (!cleanTag || !tagSlug) continue;
      await tx
        .insert(tags)
        .values({ name: cleanTag, slug: tagSlug })
        .onConflictDoNothing({ target: tags.slug });
      const [tagRow] = await tx.select().from(tags).where(eq(tags.slug, tagSlug)).limit(1);
      if (tagRow) {
        await tx
          .insert(catalogItemTags)
          .values({ catalogItemId: item.id, tagId: tagRow.id })
          .onConflictDoNothing();
      }
    }

    await tx.insert(auditLogs).values({
      actorId,
      action: 'catalog.create',
      entityType: 'catalog_item',
      entityId: item.id,
      payloadJson: { slug, title: item.title },
    });

    return { item, model };
  });

  let queuedSliceJobs = 0;
  if (queue) {
    const jobIds = await enqueueItemPreslice(
      db,
      queue,
      created.model.id,
      input.allowedMaterialCodes,
      input.allowedPresetIds ?? [],
    );
    queuedSliceJobs = jobIds.length;
  }

  return { id: created.item.id, slug: created.item.slug, queuedSliceJobs };
}

export async function updateCatalogItem(
  db: Database,
  meili: MeiliClient | null,
  actorId: string,
  id: string,
  rawPatch: z.output<typeof updateCatalogPatchSchema>,
): Promise<{ id: string; slug: string; status: string }> {
  const [existing] = await db.select().from(catalogItems).where(eq(catalogItems.id, id)).limit(1);
  if (!existing) throw new AdminCatalogNotFoundError('Model katalog tidak ditemukan.');

  const [licenseRow] = await db.select().from(licenses).where(eq(licenses.id, existing.licenseId)).limit(1);
  if (!licenseRow) throw new AdminCatalogNotFoundError('Data lisensi tidak ditemukan.');

  const nextIpCleared = rawPatch.ipCleared ?? existing.ipCleared;
  const nextNoFoodSafe = rawPatch.noFoodSafeClaim ?? existing.noFoodSafeClaim;
  const nextStatus = rawPatch.status ?? existing.status;

  const nextCreator = rawPatch.creatorName !== undefined ? rawPatch.creatorName : licenseRow.creatorName;
  const nextOrigTitle =
    rawPatch.originalTitle !== undefined ? rawPatch.originalTitle : licenseRow.originalTitle;
  const nextSourceUrl = rawPatch.sourceUrl !== undefined ? rawPatch.sourceUrl : licenseRow.sourceUrl;
  const nextLicVer =
    rawPatch.licenseVersion !== undefined ? rawPatch.licenseVersion : licenseRow.licenseVersion;
  const nextCapturedAt =
    rawPatch.retrievedAt !== undefined
      ? rawPatch.retrievedAt
        ? new Date(`${rawPatch.retrievedAt}T00:00:00Z`)
        : null
      : licenseRow.capturedAt;

  if (nextStatus === 'PUBLISHED') {
    const problems: string[] = [];
    if (!nextIpCleared) problems.push('ipCleared');
    if (!nextNoFoodSafe) problems.push('noFoodSafeClaim');
    const licCheck = checkLicense({
      kind: licenseRow.type,
      ...(nextCreator ? { creator: nextCreator } : {}),
      ...(nextOrigTitle ? { originalTitle: nextOrigTitle } : {}),
      ...(nextSourceUrl ? { sourceUrl: nextSourceUrl } : {}),
      ...(nextLicVer ? { licenseVersion: nextLicVer } : {}),
      ...(nextCapturedAt ? { retrievedAt: nextCapturedAt.toISOString().slice(0, 10) } : {}),
      ...(licenseRow.proofStorageKey ? { proofKey: licenseRow.proofStorageKey } : {}),
      modified: rawPatch.isModified ?? licenseRow.isModified,
    });
    if (!licCheck.ok) problems.push(...licCheck.problems.map((p) => `license.${p}`));

    const nextMaterials = rawPatch.allowedMaterialCodes ?? existing.allowedMaterialCodes;
    const nextPresetIds = rawPatch.allowedPresetIds ?? existing.allowedPresetIds;
    const curatedPairs = new Set(CURATED_PRESLICE.map((c) => `${c.materialCode}:${c.presetCode}`));
    const sliceRows = await db
      .select({
        materialCode: materials.code,
        presetId: qualityPresets.id,
        presetCode: qualityPresets.code,
      })
      .from(sliceResults)
      .innerJoin(materials, eq(materials.id, sliceResults.materialId))
      .innerJoin(qualityPresets, eq(qualityPresets.id, sliceResults.presetId))
      .innerJoin(printerNozzles, eq(printerNozzles.id, sliceResults.nozzleId))
      .innerJoin(printers, eq(printers.id, sliceResults.printerId))
      .where(
        and(
          eq(sliceResults.modelFileId, existing.modelFileId),
          eq(sliceResults.scaleFactorBp, 10_000),
          eq(sliceResults.orientationHash, 'auto'),
          eq(printerNozzles.diameterMm, CUSTOMER_NOZZLE_MM),
          eq(printers.status, 'ACTIVE'),
        ),
      );
    const hasCuratedSlice = sliceRows.some(
      (s) =>
        curatedPairs.has(`${s.materialCode}:${s.presetCode}`) &&
        nextMaterials.includes(s.materialCode) &&
        (nextPresetIds.length === 0 || nextPresetIds.includes(s.presetId)),
    );
    if (!hasCuratedSlice) problems.push('preslice');
    if (problems.length > 0) throw new CatalogPublishError(problems);
  }

  await db.transaction(async (tx) => {
    await tx
      .update(licenses)
      .set({
        creatorName: nextCreator,
        originalTitle: nextOrigTitle,
        sourceUrl: nextSourceUrl,
        licenseVersion: nextLicVer,
        capturedAt: nextCapturedAt,
        ...(rawPatch.isModified !== undefined ? { isModified: rawPatch.isModified } : {}),
        ...(rawPatch.modificationNotes !== undefined
          ? { modificationNotes: rawPatch.modificationNotes }
          : {}),
      })
      .where(eq(licenses.id, licenseRow.id));

    await tx
      .update(catalogItems)
      .set({
        ...(rawPatch.title !== undefined ? { title: rawPatch.title } : {}),
        ...(rawPatch.titleEn !== undefined ? { titleEn: rawPatch.titleEn } : {}),
        ...(rawPatch.description !== undefined ? { description: rawPatch.description } : {}),
        ...(rawPatch.descriptionEn !== undefined ? { descriptionEn: rawPatch.descriptionEn } : {}),
        ...(rawPatch.primaryCategoryId !== undefined
          ? { primaryCategoryId: rawPatch.primaryCategoryId }
          : {}),
        ...(rawPatch.secondaryCategoryId !== undefined
          ? { secondaryCategoryId: rawPatch.secondaryCategoryId }
          : {}),
        ...(rawPatch.allowedMaterialCodes !== undefined
          ? { allowedMaterialCodes: rawPatch.allowedMaterialCodes }
          : {}),
        ...(rawPatch.allowedPresetIds !== undefined ? { allowedPresetIds: rawPatch.allowedPresetIds } : {}),
        ...(rawPatch.sizeClass !== undefined ? { sizeClass: rawPatch.sizeClass } : {}),
        ...(rawPatch.isScalable !== undefined ? { isScalable: rawPatch.isScalable } : {}),
        ...(rawPatch.minScalePct !== undefined ? { minScalePct: rawPatch.minScalePct } : {}),
        ...(rawPatch.maxScalePct !== undefined ? { maxScalePct: rawPatch.maxScalePct } : {}),
        ...(rawPatch.needsSupport !== undefined ? { needsSupport: rawPatch.needsSupport } : {}),
        ...(rawPatch.assemblyType !== undefined ? { assemblyType: rawPatch.assemblyType } : {}),
        ...(rawPatch.purpose !== undefined ? { purpose: rawPatch.purpose } : {}),
        ipCleared: nextIpCleared,
        noFoodSafeClaim: nextNoFoodSafe,
        status: nextStatus,
        ...(nextStatus === 'PUBLISHED' && !existing.publishedAt ? { publishedAt: new Date() } : {}),
      })
      .where(eq(catalogItems.id, id));

    await tx.insert(auditLogs).values({
      actorId,
      action:
        nextStatus === 'PUBLISHED' && existing.status !== 'PUBLISHED' ? 'catalog.publish' : 'catalog.update',
      entityType: 'catalog_item',
      entityId: id,
      payloadJson: { fromStatus: existing.status, toStatus: nextStatus },
    });
  });

  if (meili) {
    try {
      await syncCatalogItem(db, meili, id);
    } catch (err) {
      console.warn('[admin-catalog] meilisearch sync warning:', err instanceof Error ? err.message : err);
    }
  }
  revalidateCatalog(existing.slug);
  return { id, slug: existing.slug, status: nextStatus };
}

export async function archiveCatalogItem(
  db: Database,
  meili: MeiliClient | null,
  actorId: string,
  id: string,
): Promise<void> {
  await updateCatalogItem(db, meili, actorId, id, { status: 'ARCHIVED' });
}

export async function triggerCatalogPreslice(
  db: Database,
  queue: SliceQueue,
  actorId: string,
  id: string,
): Promise<{ queued: number }> {
  const [item] = await db.select().from(catalogItems).where(eq(catalogItems.id, id)).limit(1);
  if (!item) throw new AdminCatalogNotFoundError('Model katalog tidak ditemukan.');

  const jobIds = await enqueueItemPreslice(
    db,
    queue,
    item.modelFileId,
    item.allowedMaterialCodes,
    item.allowedPresetIds,
  );
  await db.insert(auditLogs).values({
    actorId,
    action: 'catalog.preslice',
    entityType: 'catalog_item',
    entityId: id,
    payloadJson: { queued: jobIds.length },
  });
  return { queued: jobIds.length };
}

/**
 * Stores a render the curator made in the browser as the item's next catalog photo. Real photos
 * keep the lead: the render goes behind them, or in front when the item has none yet. The search
 * document is re-synced after commit so library cards pick up a new lead image; a failed sync only
 * warns, the render stays stored.
 */
export async function appendCatalogRender(
  db: Database,
  storage: StorageDriver,
  meili: MeiliClient | null,
  itemId: string,
  png: Uint8Array,
  actorId: string,
): Promise<{ key: string }> {
  const { key, slug } = await db.transaction(async (tx) => {
    const [item] = await tx
      .select({ slug: catalogItems.slug, photosJson: catalogItems.photosJson })
      .from(catalogItems)
      .where(eq(catalogItems.id, itemId))
      .limit(1)
      .for('update');
    if (!item) throw new AdminCatalogNotFoundError('Model katalog tidak ditemukan.');

    const renderKey = buildCatalogRenderKey(itemId, nextRenderIndex(item.photosJson, itemId));
    await storage.putObject({ key: renderKey, body: Buffer.from(png), contentType: 'image/png' });
    await tx
      .update(catalogItems)
      .set({ photosJson: placeRender(item.photosJson, renderKey) })
      .where(eq(catalogItems.id, itemId));
    await tx.insert(auditLogs).values({
      actorId,
      action: 'catalog.render_added',
      entityType: 'catalog_item',
      entityId: itemId,
      payloadJson: { key: renderKey },
    });
    return { key: renderKey, slug: item.slug };
  });
  if (meili) {
    try {
      await syncCatalogItem(db, meili, itemId);
    } catch (err) {
      console.warn('[admin-catalog] meilisearch sync warning:', err instanceof Error ? err.message : err);
    }
  }
  revalidateCatalog(slug);
  return { key };
}

export async function listSearchMisses(db: Database, limit = 50) {
  return db
    .select()
    .from(searchMissLogs)
    .orderBy(desc(searchMissLogs.hitCount), desc(searchMissLogs.lastSearchedAt))
    .limit(limit);
}

export async function bulkImportCatalogZip(
  db: Database,
  storage: StorageDriver,
  queue: SliceQueue | null,
  actorId: string,
  zipBytes: Uint8Array,
): Promise<{
  created: Array<{ id: string; slug: string; title: string; queuedSliceJobs: number }>;
  errors: Array<{ row: number; message: string }>;
}> {
  let count = 0;
  let totalBytes = 0;
  const entries = unzipSync(zipBytes, {
    filter: (file) => {
      const normalized = file.name.replace(/\\/g, '/');
      if (normalized.startsWith('/') || normalized.split('/').includes('..') || normalized.includes(':')) {
        return false;
      }
      count += 1;
      if (count > MAX_ZIP_ENTRIES) return false;
      totalBytes += file.originalSize;
      return totalBytes <= MAX_ZIP_BYTES;
    },
  });

  if (count > MAX_ZIP_ENTRIES || totalBytes > MAX_ZIP_BYTES) {
    throw new AdminCatalogInputError('Arsip ZIP melebihi batas aman ukuran atau jumlah file.');
  }

  const fileMap = new Map<string, { name: string; bytes: Uint8Array }>();
  for (const [name, bytes] of Object.entries(entries)) {
    const clean = name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean || clean.endsWith('/')) continue;
    fileMap.set(clean.toLowerCase(), { name: clean.split('/').pop() ?? clean, bytes });
    const base = (clean.split('/').pop() ?? '').toLowerCase();
    if (base && !fileMap.has(base)) {
      fileMap.set(base, { name: clean.split('/').pop() ?? clean, bytes });
    }
  }

  const csvEntry =
    fileMap.get('catalog.csv') ??
    fileMap.get('metadata.csv') ??
    [...fileMap.entries()].find(([k]) => k.endsWith('.csv'))?.[1];
  if (!csvEntry) {
    throw new AdminCatalogInputError('Tidak ditemukan file CSV di dalam arsip ZIP.');
  }

  const { rows, errors: csvErrors } = parseBulkImportCsv(new TextDecoder().decode(csvEntry.bytes));
  const errors = [...csvErrors];
  const created: Array<{ id: string; slug: string; title: string; queuedSliceJobs: number }> = [];

  const catRows = await db.select({ id: categories.id, slug: categories.slug }).from(categories);
  const catBySlug = new Map(catRows.map((c) => [c.slug, c.id]));

  for (const [idx, row] of rows.entries()) {
    const rowNumber = idx + 2;
    const primaryCatId = catBySlug.get(row.primaryCategorySlug);
    if (!primaryCatId) {
      errors.push({ row: rowNumber, message: `Kategori '${row.primaryCategorySlug}' tidak ditemukan.` });
      continue;
    }
    const secondaryCatId = row.secondaryCategorySlug
      ? (catBySlug.get(row.secondaryCategorySlug) ?? null)
      : null;
    const modelEntry = fileMap.get(row.filename.toLowerCase());
    if (!modelEntry) {
      errors.push({ row: rowNumber, message: `File model '${row.filename}' tidak ada di dalam ZIP.` });
      continue;
    }

    const proofFile = row.proofFilename ? fileMap.get(row.proofFilename.toLowerCase()) : undefined;
    const photos = row.photoFilenames
      .map((name) => fileMap.get(name.toLowerCase()))
      .filter((entry): entry is { name: string; bytes: Uint8Array } => Boolean(entry));

    try {
      const inserted = await createCatalogItem(db, storage, queue, actorId, {
        title: row.title,
        titleEn: row.titleEn,
        slug: row.slug,
        description: row.description,
        descriptionEn: row.descriptionEn,
        primaryCategoryId: primaryCatId,
        secondaryCategoryId: secondaryCatId,
        tags: row.tags,
        allowedMaterialCodes: row.allowedMaterials,
        sizeClass: row.sizeClass,
        isScalable: row.isScalable,
        minScalePct: row.minScalePct,
        maxScalePct: row.maxScalePct,
        needsSupport: row.needsSupport,
        assemblyType: row.assemblyType,
        purpose: row.purpose,
        designSource: row.designSource,
        license: {
          type: row.licenseType,
          creatorName: row.creatorName,
          originalTitle: row.originalTitle,
          sourceUrl: row.sourceUrl,
          licenseVersion: row.licenseVersion,
          retrievedAt: row.retrievedAt,
          isModified: row.isModified,
          modificationNotes: row.modificationNotes,
          proofFile,
        },
        modelFile: modelEntry,
        photos,
        ipCleared: false,
        noFoodSafeClaim: false,
      });
      created.push({ ...inserted, title: row.title });
    } catch (err) {
      errors.push({
        row: rowNumber,
        message: err instanceof Error ? err.message : 'Gagal menyimpan baris katalog.',
      });
    }
  }

  return { created, errors };
}
