import { describe, expect, it } from 'vitest';
import { type CompletedJob, toCalibrationRun, toCalibrationRuns } from './runs.ts';

const base: CompletedJob = {
  completedAt: new Date('2026-11-20T08:00:00Z'),
  printerId: 'p1s',
  nozzleMm: 0.4,
  materialId: 'pla',
  presetId: 'standar',
  serverEstWeightG: 40,
  serverEstSeconds: 3600,
  reslicedOnPc: false,
  pcEstWeightG: null,
  pcEstSeconds: null,
  actualWeightG: 41,
  actualSeconds: 3900,
};

describe('toCalibrationRun (M9-Q2)', () => {
  it('compares actuals with the server slice estimate', () => {
    expect(toCalibrationRun(base)).toEqual({
      printedAt: base.completedAt,
      printerId: 'p1s',
      nozzleMm: 0.4,
      materialId: 'pla',
      presetId: 'standar',
      estWeightGrams: 40,
      estSeconds: 3600,
      actualWeightGrams: 41,
      actualSeconds: 3900,
    });
  });

  it('uses the Bambu Studio PC estimate when Saf re-sliced the job', () => {
    const run = toCalibrationRun({ ...base, reslicedOnPc: true, pcEstWeightG: 43, pcEstSeconds: 4000 });
    expect(run).toMatchObject({ estWeightGrams: 43, estSeconds: 4000, presetId: 'pc' });
  });

  it('labels jobs without a preset (manual review) as manual', () => {
    expect(toCalibrationRun({ ...base, presetId: null })?.presetId).toBe('manual');
  });

  it('skips jobs that lack an estimate, an actual, or a completion time', () => {
    expect(toCalibrationRun({ ...base, completedAt: null })).toBeNull();
    expect(toCalibrationRun({ ...base, actualSeconds: null })).toBeNull();
    expect(toCalibrationRun({ ...base, actualWeightG: 0 })).toBeNull();
    expect(toCalibrationRun({ ...base, serverEstSeconds: 0 })).toBeNull();
    expect(
      toCalibrationRun({ ...base, reslicedOnPc: true, pcEstWeightG: null, pcEstSeconds: 4000 }),
    ).toBeNull();
  });

  it('maps a list and drops the unusable ones', () => {
    expect(toCalibrationRuns([base, { ...base, actualWeightG: null }])).toHaveLength(1);
  });
});
