import { describe, expect, it } from 'vitest';
import { billableWeightGrams } from './billable-weight.ts';

describe('billableWeightGrams', () => {
  it('uses actual weight when it exceeds the volumetric weight', () => {
    // 90 × 100 × 97.2 mm = 874.8 cm³ / 6 = 145.8 g < 41 + 150 = 191 g
    expect(
      billableWeightGrams({ filamentGrams: 41, packagingGrams: 150, sizeMm: [70, 80, 77.2], paddingMm: 10 }),
    ).toBe(191);
  });

  it('uses volumetric weight for a large light parcel (J&T P×L×T / 6000)', () => {
    // 270 × 270 × 220 mm = 16 038 cm³ / 6 = 2 673 g
    expect(
      billableWeightGrams({
        filamentGrams: 120,
        packagingGrams: 200,
        sizeMm: [250, 250, 200],
        paddingMm: 10,
      }),
    ).toBe(2_673);
  });

  it('rounds up to whole grams', () => {
    // 100 × 100 × 100 mm = 1 000 cm³ / 6 = 166.67 → 167
    expect(
      billableWeightGrams({ filamentGrams: 1, packagingGrams: 0, sizeMm: [100, 100, 100], paddingMm: 0 }),
    ).toBe(167);
  });

  it('rejects negative or non-finite input', () => {
    expect(() =>
      billableWeightGrams({ filamentGrams: -1, packagingGrams: 0, sizeMm: [1, 1, 1], paddingMm: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      billableWeightGrams({ filamentGrams: 1, packagingGrams: 0, sizeMm: [1, Number.NaN, 1], paddingMm: 0 }),
    ).toThrow(RangeError);
  });
});
