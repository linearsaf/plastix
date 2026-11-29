/**
 * Laporan kalibrasi dan gerbang akurasi Fase 0 (PRD bagian Metrik keberhasilan).
 * Selisih = |aktual − estimasi| ÷ aktual × 100. Waktu dikoreksi dengan faktor yang dihitung hanya dari
 * cetakan SEBELUMNYA di printer yang sama, supaya akurasi tidak diukur dengan data yang membentuk faktornya.
 */
export type CalibrationRun = {
  printedAt: Date;
  printerId: string;
  nozzleMm: number;
  materialId: string;
  presetId: string;
  estWeightGrams: number;
  estSeconds: number;
  actualWeightGrams: number;
  actualSeconds: number;
};

export type Thresholds = { weightPct: number; timePct: number; minRuns: number };

/** PRD §14: physical test prints of 3–5 models must reach weight ≤ 5 % and time ≤ 15 %. */
export const ACCURACY_GATE: Thresholds = { weightPct: 5, timePct: 15, minRuns: 5 };

export type ComboReport = {
  combo: string;
  runs: number;
  weightMapePct: number;
  timeMapeCorrectedPct: number;
  pass: boolean;
};

/** Gate failure as a code plus params, so the UI can translate it. */
export type CalibrationReason =
  | { code: 'no_runs' }
  | { code: 'too_few_runs'; runs: number; min: number }
  | { code: 'weight_over'; pct: number; limit: number }
  | { code: 'time_over'; pct: number; limit: number }
  | { code: 'combo_failed'; combo: string };

export type CalibrationReport = {
  runs: number;
  weightMapePct: number;
  timeMapeRawPct: number;
  timeMapeCorrectedPct: number;
  timeFactorByPrinter: Record<string, number>;
  byCombo: ComboReport[];
  gatePass: boolean;
  reasons: CalibrationReason[];
};

const pctError = (actual: number, estimate: number) => (Math.abs(actual - estimate) / actual) * 100;
const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

function median(xs: number[]): number {
  if (xs.length === 0) return 1;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

const comboKey = (r: CalibrationRun) => `${r.materialId}/${r.nozzleMm.toFixed(1)}/${r.presetId}`;

type Scored = { run: CalibrationRun; weightErr: number; timeErrRaw: number; timeErrCorrected: number };

function assertRun(r: CalibrationRun): void {
  for (const key of ['estWeightGrams', 'estSeconds', 'actualWeightGrams', 'actualSeconds'] as const) {
    if (!Number.isFinite(r[key]) || r[key] <= 0) throw new RangeError(`${key} must be a finite number > 0`);
  }
}

export function calibrationReport(runs: CalibrationRun[], t: Thresholds = ACCURACY_GATE): CalibrationReport {
  runs.forEach(assertRun);
  const sorted = [...runs].sort((a, b) => a.printedAt.getTime() - b.printedAt.getTime());
  const ratiosSoFar = new Map<string, number[]>();
  const scored: Scored[] = sorted.map((run) => {
    const earlier = ratiosSoFar.get(run.printerId) ?? [];
    const factor = median(earlier);
    const scoredRun = {
      run,
      weightErr: pctError(run.actualWeightGrams, run.estWeightGrams),
      timeErrRaw: pctError(run.actualSeconds, run.estSeconds),
      timeErrCorrected: pctError(run.actualSeconds, run.estSeconds * factor),
    };
    ratiosSoFar.set(run.printerId, [...earlier, run.actualSeconds / run.estSeconds]);
    return scoredRun;
  });

  const timeFactorByPrinter = Object.fromEntries(
    [...ratiosSoFar].map(([printer, ratios]) => [printer, median(ratios)]),
  );

  const groups = new Map<string, Scored[]>();
  for (const s of scored) groups.set(comboKey(s.run), [...(groups.get(comboKey(s.run)) ?? []), s]);
  const byCombo: ComboReport[] = [...groups].map(([combo, list]) => {
    const weightMapePct = mean(list.map((s) => s.weightErr));
    const timeMapeCorrectedPct = mean(list.map((s) => s.timeErrCorrected));
    return {
      combo,
      runs: list.length,
      weightMapePct,
      timeMapeCorrectedPct,
      pass: weightMapePct <= t.weightPct && timeMapeCorrectedPct <= t.timePct,
    };
  });

  const weightMapePct = mean(scored.map((s) => s.weightErr));
  const timeMapeRawPct = mean(scored.map((s) => s.timeErrRaw));
  const timeMapeCorrectedPct = mean(scored.map((s) => s.timeErrCorrected));

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const reasons: CalibrationReason[] = [];
  // Never "pass" on no evidence: the old spike reported LOLOS without a single real print.
  if (scored.length === 0) reasons.push({ code: 'no_runs' });
  else if (scored.length < t.minRuns)
    reasons.push({ code: 'too_few_runs', runs: scored.length, min: t.minRuns });
  if (weightMapePct > t.weightPct)
    reasons.push({ code: 'weight_over', pct: round2(weightMapePct), limit: t.weightPct });
  if (timeMapeCorrectedPct > t.timePct)
    reasons.push({ code: 'time_over', pct: round2(timeMapeCorrectedPct), limit: t.timePct });
  for (const c of byCombo) if (!c.pass) reasons.push({ code: 'combo_failed', combo: c.combo });

  return {
    runs: scored.length,
    weightMapePct,
    timeMapeRawPct,
    timeMapeCorrectedPct,
    timeFactorByPrinter,
    byCombo,
    gatePass: reasons.length === 0,
    reasons,
  };
}
