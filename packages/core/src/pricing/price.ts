import { assertNonNegative, assertPositive, assertPositiveInteger } from '../shared/assert.ts';

/**
 * One order line, PRD §6:
 * P = ceil_k( max(P_min, (q × (m × h_mat × (1 + w) + t_cal × r + F) + S) × (1 + fee)) )
 * with t_cal = slicer hours × timeCorrectionFactor and ceil_k = round up to `roundingStepIdr`.
 * All parameters come from the owner's PricingConfig; no prices live in code.
 */
export type PricingParams = {
  /** h_mat × 1000, rupiah per kg */
  materialPricePerKg: number;
  /** w, e.g. 0.10 = 10 % purge/failure reserve */
  wasteFactor: number;
  /** r_mesin, rupiah per machine hour */
  machineRatePerHour: number;
  /** per-printer actual ÷ estimated time (calibration), > 0 */
  timeCorrectionFactor: number;
  /** F, rupiah per unit */
  postProcessPerUnit: number;
  /** S, rupiah per line */
  setupPerLine: number;
  /** uniform payment-gateway reserve, e.g. 0.007 = 0.7 % (never shown as a fee) */
  paymentFeeReservePct: number;
  /** P_min, rupiah */
  minLinePrice: number;
  /** k, rupiah, >= 1 */
  roundingStepIdr: number;
};

export type SlotUsage = { weightGrams: number; materialPricePerKg: number };

export type LineInput = {
  weightGrams: number;
  printSeconds: number;
  quantity: number;
  /** Optional per-slot breakdown (AMS multi-colour). When non-empty, replaces single-filament weight × materialPricePerKg. */
  slots?: readonly SlotUsage[] | undefined;
};

export function computeLinePrice(line: LineInput, params: PricingParams): number {
  assertPositiveInteger('quantity', line.quantity);
  assertNonNegative('weightGrams', line.weightGrams);
  assertNonNegative('printSeconds', line.printSeconds);
  for (const [name, value] of Object.entries(params)) assertNonNegative(name, value);
  assertPositive('timeCorrectionFactor', params.timeCorrectionFactor);
  if (params.roundingStepIdr < 1) throw new RangeError('roundingStepIdr must be >= 1');

  let rawMaterialCost = line.weightGrams * (params.materialPricePerKg / 1000);
  if (line.slots && line.slots.length > 0) {
    rawMaterialCost = 0;
    for (const slot of line.slots) {
      assertNonNegative('slot.weightGrams', slot.weightGrams);
      assertNonNegative('slot.materialPricePerKg', slot.materialPricePerKg);
      rawMaterialCost += slot.weightGrams * (slot.materialPricePerKg / 1000);
    }
  }

  const unit =
    rawMaterialCost * (1 + params.wasteFactor) +
    (line.printSeconds / 3600) * params.timeCorrectionFactor * params.machineRatePerHour +
    params.postProcessPerUnit;
  const subtotal = (line.quantity * unit + params.setupPerLine) * (1 + params.paymentFeeReservePct);
  const raw = Math.max(params.minLinePrice, subtotal);

  // Round to whole cents first so float noise (3300.0000000000005) can't bump a step.
  const cents = Math.round(raw * 100) / 100;
  return Math.ceil(cents / params.roundingStepIdr) * params.roundingStepIdr;
}
