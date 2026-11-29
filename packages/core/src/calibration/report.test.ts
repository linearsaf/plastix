import { expect, it } from 'vitest';
import { ACCURACY_GATE, type CalibrationRun, calibrationReport } from './report.ts';

const run = (day: string, estG: number, estS: number, actG: number, actS: number): CalibrationRun => ({
  printedAt: new Date(`${day}T08:00:00+07:00`),
  printerId: 'p1s-1',
  nozzleMm: 0.4,
  materialId: 'pla',
  presetId: 'std',
  estWeightGrams: estG,
  estSeconds: estS,
  actualWeightGrams: actG,
  actualSeconds: actS,
});

const runs = [
  run('2026-12-01', 100, 3_600, 102, 3_960),
  run('2026-12-02', 50, 1_800, 49, 1_980),
  run('2026-12-03', 200, 7_200, 204, 7_920),
];
const small = { weightPct: 5, timePct: 15, minRuns: 3 };

it('computes weight and time errors with a prospective time factor', () => {
  const r = calibrationReport(runs, small);
  expect(r.weightMapePct).toBeCloseTo(1.9875, 3);
  expect(r.timeMapeRawPct).toBeCloseTo(9.0909, 3);
  expect(r.timeMapeCorrectedPct).toBeCloseTo(3.0303, 3);
  expect(r.timeFactorByPrinter['p1s-1']).toBeCloseTo(1.1, 6);
  expect(r.gatePass).toBe(true);
});

it('fails the gate with too few runs', () => {
  const r = calibrationReport(runs, ACCURACY_GATE);
  expect(r.gatePass).toBe(false);
  expect(r.reasons).toContainEqual({ code: 'too_few_runs', runs: 3, min: 5 });
});

it('does not depend on input order', () =>
  expect(calibrationReport([...runs].reverse(), small).timeMapeCorrectedPct).toBeCloseTo(3.0303, 3));

it('fails a combo whose weight is off', () => {
  const r = calibrationReport([...runs, run('2026-12-04', 100, 3_600, 120, 3_960)], { ...small, minRuns: 4 });
  expect(r.byCombo[0]?.pass).toBe(false);
  expect(r.gatePass).toBe(false);
  expect(r.reasons).toContainEqual({ code: 'weight_over', pct: expect.any(Number), limit: 5 });
  expect(r.reasons).toContainEqual({ code: 'combo_failed', combo: 'pla/0.4/std' });
});

it('returns zeros, not NaN, for no runs', () => {
  const r = calibrationReport([], small);
  expect(r.weightMapePct).toBe(0);
  expect(r.gatePass).toBe(false);
});

it('never passes without real print data and says why', () => {
  const r = calibrationReport([]);
  expect(r.gatePass).toBe(false);
  expect(r.reasons[0]).toEqual({ code: 'no_runs' });
});

it('rejects a run with non-positive actual or estimated values', () => {
  expect(() => calibrationReport([run('2026-12-01', 100, 3_600, 0, 3_960)])).toThrow(RangeError);
  expect(() => calibrationReport([run('2026-12-01', 100, 0, 100, 3_960)])).toThrow(RangeError);
});

it('reports time_over with a 2-decimal percentage', () => {
  const r = calibrationReport([run('2026-12-01', 100, 3_600, 100, 7_200)], { ...small, minRuns: 1 });
  expect(r.reasons).toContainEqual({ code: 'time_over', pct: 50, limit: 15 });
});
