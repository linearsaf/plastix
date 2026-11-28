import { catalogItems, type Database, qualityPresets } from '@plastix/db';
import { CURATED_PRESLICE, enqueueSlice, type SliceJobData, type SliceQueue } from '@plastix/queue';
import { eq, inArray } from 'drizzle-orm';

export interface PresliceItem {
  modelFileId: string;
  allowedMaterialCodes: readonly string[];
  /** Empty = every preset. The admin maps catalog preset ids to codes. */
  allowedPresetCodes: readonly string[];
}

/**
 * Queues the curated combinations (ADR 0003) a catalog item allows, at pre-slice priority,
 * on the default 0.4 mm nozzle, 100 % scale and the file's own orientation.
 */
export async function enqueuePreslice(
  item: PresliceItem,
  enqueue: (data: SliceJobData) => Promise<string>,
): Promise<string[]> {
  const ids: string[] = [];
  for (const { materialCode, presetCode } of CURATED_PRESLICE) {
    if (!item.allowedMaterialCodes.includes(materialCode)) continue;
    if (item.allowedPresetCodes.length > 0 && !item.allowedPresetCodes.includes(presetCode)) continue;
    ids.push(
      await enqueue({
        modelFileId: item.modelFileId,
        materialCode,
        presetCode,
        nozzleMm: 0.4,
        scaleFactorBp: 10_000,
        rotationDeg: null,
        source: 'preslice',
      }),
    );
  }
  return ids;
}

/** Resolves a catalog item's allowed presets from DB and enqueues its curated pre-slices. */
export async function enqueueCatalogPreslice(
  db: Database,
  queue: SliceQueue,
  catalogItemId: string,
): Promise<string[]> {
  const [item] = await db
    .select({
      modelFileId: catalogItems.modelFileId,
      allowedMaterialCodes: catalogItems.allowedMaterialCodes,
      allowedPresetIds: catalogItems.allowedPresetIds,
    })
    .from(catalogItems)
    .where(eq(catalogItems.id, catalogItemId))
    .limit(1);
  if (!item) return [];

  let allowedPresetCodes: string[] = [];
  if (item.allowedPresetIds.length > 0) {
    const presetRows = await db
      .select({ code: qualityPresets.code })
      .from(qualityPresets)
      .where(inArray(qualityPresets.id, item.allowedPresetIds));
    allowedPresetCodes = presetRows.map((p) => p.code);
  }

  return enqueuePreslice(
    {
      modelFileId: item.modelFileId,
      allowedMaterialCodes: item.allowedMaterialCodes,
      allowedPresetCodes,
    },
    (data) => enqueueSlice(queue, data),
  );
}
