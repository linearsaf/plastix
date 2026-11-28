/*
 * The scale an item slices at: the customer's 10-400 % scale times a unit correction from the
 * unit prompt. Only the product reaches the slicer (and the slice cache key).
 */

export const MIN_SCALE_BP = 1_000;
export const MAX_SCALE_BP = 40_000;

/** Scale sent to slicing: the unit correction times the customer's scale. */
export const totalScaleBp = (item: { scaleBp: number; unitFactor: number }) =>
  Math.round(item.scaleBp * item.unitFactor);

/** Unit corrections the unit prompt can apply (the sandbox's suggestions). */
const UNIT_FACTORS = [10, 25.4, 0.1] as const;

/**
 * A job's total scale split back into the unit correction and the customer's 10-400 % scale,
 * always so that `totalScaleBp` gives the same total. When several splits fit (254 000 is ×25.4
 * at 100 % or ×10 at 254 %), the one with the customer scale nearest 100 % wins. A total that
 * splits no way is kept whole as the customer scale (outside the slider's range, same slice).
 */
export function splitScale(totalBp: number): { scaleBp: number; unitFactor: number } {
  const fits = [1, ...UNIT_FACTORS]
    .map((unitFactor) => ({ scaleBp: Math.round(totalBp / unitFactor), unitFactor }))
    .filter(
      ({ scaleBp, unitFactor }) =>
        scaleBp >= MIN_SCALE_BP && scaleBp <= MAX_SCALE_BP && Math.round(scaleBp * unitFactor) === totalBp,
    );
  const distance = (bp: number) => Math.abs(Math.log(bp / 10_000));
  const best = fits.sort((a, b) => distance(a.scaleBp) - distance(b.scaleBp))[0];
  return best ?? { scaleBp: totalBp, unitFactor: 1 };
}

export const clampScaleBp = (bp: number) => Math.min(MAX_SCALE_BP, Math.max(MIN_SCALE_BP, Math.round(bp)));
