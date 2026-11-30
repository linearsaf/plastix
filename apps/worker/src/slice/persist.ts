import {
  assessments,
  type Database,
  materials,
  modelFiles,
  printerNozzles,
  printers,
  qualityPresets,
  sliceResults,
} from '@taktils/db';
import type { SliceJobData } from '@taktils/queue';
import { and, asc, eq, isNotNull, isNull, sql } from 'drizzle-orm';

export interface Combination {
  printerId: string;
  nozzleId: string;
  presetId: string;
  materialId: string;
  supportsMultiColor: boolean;
}

export async function findModelFile(db: Database, id: string) {
  const [row] = await db
    .select()
    .from(modelFiles)
    .where(and(eq(modelFiles.id, id), isNull(modelFiles.deletedAt)));
  return row;
}

/** Ids for the requested printer setup, or the reason it cannot be offered. */
export async function resolveCombination(
  db: Database,
  data: SliceJobData,
): Promise<{ ok: true; combo: Combination } | { ok: false; printerId?: string; reason: string }> {
  const [printer] = await db
    .select()
    .from(printers)
    .where(eq(printers.status, 'ACTIVE'))
    .orderBy(asc(printers.createdAt))
    .limit(1);
  if (!printer) return { ok: false, reason: 'Tidak ada printer aktif.' };
  const [nozzle] = await db
    .select()
    .from(printerNozzles)
    .where(and(eq(printerNozzles.printerId, printer.id), eq(printerNozzles.diameterMm, data.nozzleMm)));
  if (!nozzle?.isActive)
    return { ok: false, printerId: printer.id, reason: `Nozzle ${data.nozzleMm} mm tidak aktif.` };
  const [preset] = await db.select().from(qualityPresets).where(eq(qualityPresets.code, data.presetCode));
  if (!preset) return { ok: false, printerId: printer.id, reason: `Preset ${data.presetCode} tidak ada.` };
  const [material] = await db.select().from(materials).where(eq(materials.code, data.materialCode));
  if (!material?.isActive)
    return { ok: false, printerId: printer.id, reason: `Material ${data.materialCode} tidak aktif.` };
  return {
    ok: true,
    combo: {
      printerId: printer.id,
      nozzleId: nozzle.id,
      presetId: preset.id,
      materialId: material.id,
      supportsMultiColor: material.supportsMultiColor,
    },
  };
}

export interface SliceKey extends Omit<Combination, 'supportsMultiColor'> {
  modelFileId: string;
  scaleFactorBp: number;
  orientationHash: string;
  profileVersion: string;
}

const keyWhere = (k: SliceKey) =>
  and(
    eq(sliceResults.modelFileId, k.modelFileId),
    eq(sliceResults.printerId, k.printerId),
    eq(sliceResults.nozzleId, k.nozzleId),
    eq(sliceResults.presetId, k.presetId),
    eq(sliceResults.materialId, k.materialId),
    eq(sliceResults.scaleFactorBp, k.scaleFactorBp),
    eq(sliceResults.orientationHash, k.orientationHash),
    eq(sliceResults.profileVersion, k.profileVersion),
  );

/** The cached row for this key; `gcodePurgedAt` set means its G-code is gone and must be re-sliced. */
export async function findSliceResult(
  db: Database,
  key: SliceKey,
): Promise<{ id: string; gcodePurgedAt: Date | null } | undefined> {
  const [row] = await db
    .select({ id: sliceResults.id, gcodePurgedAt: sliceResults.gcodePurgedAt })
    .from(sliceResults)
    .where(keyWhere(key));
  return row;
}

export interface AssessmentRow {
  modelFileId: string;
  printerId: string;
  nozzleDiameterMm: number;
  materialCode: string;
  scaleFactor: number;
  status: 'PASS' | 'WARN' | 'MANUAL_REVIEW' | 'REJECT';
  checksJson: unknown;
}

export async function saveAssessment(db: Database, row: AssessmentRow): Promise<void> {
  await db.insert(assessments).values(row);
}

export interface SlicedPart {
  partIndex: number;
  weightG: number;
  slotCount?: number | undefined;
  slotWeightsGrams?: number[] | undefined;
  printTimeSeconds: number;
  layerCount: number;
  filamentMeters: number;
  outputStorageKey: string;
  warnings: string[];
}

/**
 * Stores the assessment and the aggregated slice in one transaction. Identical concurrent work
 * collides on the cache key's unique index: the loser keeps the winner's row and returns its id.
 * A row whose G-code retention purged is re-filled in place (same id, so orders and carts that
 * point at it get their G-code back) and counts as new; a live row is never rewritten.
 */
export async function saveSliceResult(
  db: Database,
  key: SliceKey,
  assessment: AssessmentRow,
  parts: SlicedPart[],
): Promise<string> {
  const totalWeightG = Math.round(parts.reduce((s, p) => s + p.weightG, 0) * 100) / 100;
  const maxSlots = Math.max(1, ...parts.map((p) => p.slotCount ?? p.slotWeightsGrams?.length ?? 1));
  const hasSlotWeights = parts.some((p) => p.slotWeightsGrams && p.slotWeightsGrams.length > 0);
  const slotWeightsJson = hasSlotWeights
    ? Array.from({ length: maxSlots }, (_, index) => {
        const sum = parts.reduce((acc, p) => {
          const slotWeight = p.slotWeightsGrams?.[index];
          if (slotWeight !== undefined) return acc + slotWeight;
          return index === 0 && !p.slotWeightsGrams?.length ? acc + p.weightG : acc;
        }, 0);
        return Math.round(sum * 100) / 100;
      })
    : [];
  return db.transaction(async (tx) => {
    await tx.insert(assessments).values(assessment);
    await tx
      .insert(sliceResults)
      .values({
        ...key,
        slotCount: maxSlots,
        slotWeightsJson,
        filamentWeightG: totalWeightG,
        printTimeSeconds: parts.reduce((s, p) => s + p.printTimeSeconds, 0),
        filamentMeters: Math.round(parts.reduce((s, p) => s + p.filamentMeters, 0) * 1000) / 1000,
        layerCount: Math.max(...parts.map((p) => p.layerCount)),
        outputStorageKey: parts[0]?.outputStorageKey ?? null,
        slicerWarningsJson: parts.flatMap((p) => p.warnings),
        partsJson: parts.map(({ partIndex, weightG, printTimeSeconds, layerCount, outputStorageKey }) => ({
          partIndex,
          weightG,
          printTimeSeconds,
          layerCount,
          outputStorageKey,
        })),
      })
      .onConflictDoUpdate({
        target: [
          sliceResults.modelFileId,
          sliceResults.printerId,
          sliceResults.nozzleId,
          sliceResults.presetId,
          sliceResults.materialId,
          sliceResults.scaleFactorBp,
          sliceResults.orientationHash,
          sliceResults.profileVersion,
        ],
        set: {
          outputStorageKey: sql.raw(`excluded.${sliceResults.outputStorageKey.name}`),
          partsJson: sql.raw(`excluded.${sliceResults.partsJson.name}`),
          gcodePurgedAt: null,
          // A refill is a fresh slice: G-code retention counts its 30 days from here. The value is
          // the insert's now(), the same instant as the assessment above (quotes.ts pairs them).
          createdAt: sql.raw(`excluded.${sliceResults.createdAt.name}`),
        },
        setWhere: isNotNull(sliceResults.gcodePurgedAt),
      });
    const [row] = await tx.select({ id: sliceResults.id }).from(sliceResults).where(keyWhere(key));
    if (!row) throw new Error('slice_results row missing after insert');
    return row.id;
  });
}
