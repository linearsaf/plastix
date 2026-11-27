import { CURATED_PRESLICE, type SliceJobData } from '@plastix/queue';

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
