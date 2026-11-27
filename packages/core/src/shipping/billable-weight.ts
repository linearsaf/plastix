import { assertNonNegative } from '../shared/assert.ts';

export type ParcelInput = {
  filamentGrams: number;
  packagingGrams: number;
  /** model bounding box, mm */
  sizeMm: readonly [number, number, number];
  /** added on each side of each axis, mm */
  paddingMm: number;
};

/** J&T volumetric divisor: P × L × T (cm) / 6000 = kg. */
const VOLUMETRIC_DIVISOR_CM3_PER_KG = 6000;

/** ADR 0004: bill max(actual + packaging, volumetric), rounded up to whole grams. */
export function billableWeightGrams(parcel: ParcelInput): number {
  assertNonNegative('filamentGrams', parcel.filamentGrams);
  assertNonNegative('packagingGrams', parcel.packagingGrams);
  assertNonNegative('paddingMm', parcel.paddingMm);
  for (const [i, v] of parcel.sizeMm.entries()) assertNonNegative(`sizeMm[${i}]`, v);

  const [x, y, z] = parcel.sizeMm.map((v) => v + 2 * parcel.paddingMm) as [number, number, number];
  const cm3 = (x * y * z) / 1000;
  const volumetric = (cm3 / VOLUMETRIC_DIVISOR_CM3_PER_KG) * 1000;
  const actual = parcel.filamentGrams + parcel.packagingGrams;
  return Math.ceil(Math.round(Math.max(actual, volumetric) * 1000) / 1000);
}
