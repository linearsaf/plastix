import {
  type Database,
  materials,
  modelFiles,
  printerNozzles,
  qualityPresets,
  sliceResults,
} from '@taktils/db';
import { type SliceJobData, sliceJobData } from '@taktils/queue';
import { eq } from 'drizzle-orm';

/** `auto` or `x,y,z` (see `normalizeRotation`) back to the rotation the slice was made with. */
function rotationOf(orientationHash: string): [number, number, number] | null {
  if (orientationHash === 'auto') return null;
  const parts = orientationHash.split(',').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return [parts[0] as number, parts[1] as number, parts[2] as number];
}

/**
 * The upload slice job that reproduces an existing slice row exactly (same file, material,
 * preset, nozzle, scale and rotation). `'file_deleted'` when the model file or row is gone,
 * `null` when the stored combination no longer validates.
 */
export async function sliceJobDataFor(
  db: Database,
  sliceResultId: string,
): Promise<SliceJobData | 'file_deleted' | null> {
  const [row] = await db
    .select({
      slice: sliceResults,
      materialCode: materials.code,
      presetCode: qualityPresets.code,
      nozzleMm: printerNozzles.diameterMm,
      deletedAt: modelFiles.deletedAt,
    })
    .from(sliceResults)
    .innerJoin(materials, eq(materials.id, sliceResults.materialId))
    .innerJoin(qualityPresets, eq(qualityPresets.id, sliceResults.presetId))
    .innerJoin(printerNozzles, eq(printerNozzles.id, sliceResults.nozzleId))
    .innerJoin(modelFiles, eq(modelFiles.id, sliceResults.modelFileId))
    .where(eq(sliceResults.id, sliceResultId))
    .limit(1);
  if (!row || row.deletedAt) return 'file_deleted';
  const data = sliceJobData.safeParse({
    modelFileId: row.slice.modelFileId,
    materialCode: row.materialCode,
    presetCode: row.presetCode,
    nozzleMm: row.nozzleMm,
    scaleFactorBp: row.slice.scaleFactorBp,
    rotationDeg: rotationOf(row.slice.orientationHash),
    source: 'upload',
  });
  return data.success ? data.data : null;
}
