import type { CalibrationRun } from './report.ts';

/** A finished production job with the numbers the calibration report needs (whole job, all units). */
export type CompletedJob = {
  completedAt: Date | null;
  printerId: string;
  nozzleMm: number;
  materialId: string;
  /** Null for manual-review items that never had a server slice. */
  presetId: string | null;
  serverEstWeightG: number | null;
  serverEstSeconds: number | null;
  /** Saf re-sliced in Bambu Studio on the PC and typed its estimate (M9-Q2). */
  reslicedOnPc: boolean;
  pcEstWeightG: number | null;
  pcEstSeconds: number | null;
  actualWeightG: number | null;
  actualSeconds: number | null;
};

const usable = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0;

/**
 * Compares the actuals with the estimate that was actually printed: the PC estimate when Saf
 * re-sliced, otherwise the server slice. Jobs missing either side are left out, never guessed.
 */
export function toCalibrationRun(job: CompletedJob): CalibrationRun | null {
  const estWeight = job.reslicedOnPc ? job.pcEstWeightG : job.serverEstWeightG;
  const estSeconds = job.reslicedOnPc ? job.pcEstSeconds : job.serverEstSeconds;
  if (!job.completedAt) return null;
  if (!usable(estWeight) || !usable(estSeconds) || !usable(job.actualWeightG) || !usable(job.actualSeconds))
    return null;
  return {
    printedAt: job.completedAt,
    printerId: job.printerId,
    nozzleMm: job.nozzleMm,
    materialId: job.materialId,
    // PC settings may differ from the preset, so re-sliced jobs form their own combo.
    presetId: job.reslicedOnPc ? 'pc' : (job.presetId ?? 'manual'),
    estWeightGrams: estWeight,
    estSeconds,
    actualWeightGrams: job.actualWeightG,
    actualSeconds: job.actualSeconds,
  };
}

export function toCalibrationRuns(jobs: readonly CompletedJob[]): CalibrationRun[] {
  return jobs.map(toCalibrationRun).filter((r): r is CalibrationRun => r !== null);
}
