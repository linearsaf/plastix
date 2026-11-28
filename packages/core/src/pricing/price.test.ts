import { describe, expect, it } from 'vitest';
import { computeLinePrice, type PricingParams } from './price.ts';

const params: PricingParams = {
  materialPricePerKg: 220_000,
  wasteFactor: 0.1,
  machineRatePerHour: 9_000,
  timeCorrectionFactor: 1,
  postProcessPerUnit: 2_000,
  setupPerLine: 5_000,
  paymentFeeReservePct: 0.007,
  minLinePrice: 15_000,
  roundingStepIdr: 500,
};

describe('computeLinePrice', () => {
  it('matches the PRD formula worked by hand', () => {
    // 41 g × 220 × 1.1 = 9 922; 2.3 h × 9 000 = 20 700; + F 2 000 → 32 622; + S → 37 622; × 1.007 = 37 885.35 → ceil 500
    expect(computeLinePrice({ weightGrams: 41, printSeconds: 8_280, quantity: 1 }, params)).toBe(38_000);
  });

  it('multiplies the per-unit cost by quantity but adds setup once', () => {
    // unit 32 622 × 3 = 97 866 + 5 000 = 102 866 × 1.007 = 103 586.06 → 104 000
    expect(computeLinePrice({ weightGrams: 41, printSeconds: 8_280, quantity: 3 }, params)).toBe(104_000);
  });

  it('applies the printer time-correction factor to machine time only', () => {
    // 2.3 h × 1.2 × 9 000 = 24 840 → unit 36 762 + 5 000 = 41 762 × 1.007 = 42 054.33 → 42 500
    const p = { ...params, timeCorrectionFactor: 1.2 };
    expect(computeLinePrice({ weightGrams: 41, printSeconds: 8_280, quantity: 1 }, p)).toBe(42_500);
  });

  it('rounds the minimum line price up to the step as well', () => {
    const p = { ...params, minLinePrice: 15_100 };
    expect(computeLinePrice({ weightGrams: 1, printSeconds: 60, quantity: 1 }, p)).toBe(15_500);
  });

  it('never returns less than the minimum and always a multiple of the step', () => {
    for (const w of [0, 3, 41, 250]) {
      const price = computeLinePrice({ weightGrams: w, printSeconds: w * 120, quantity: 1 }, params);
      expect(price).toBeGreaterThanOrEqual(15_000);
      expect(price % 500).toBe(0);
    }
  });

  it('does not let floating-point noise bump a price to the next step', () => {
    const p = {
      ...params,
      wasteFactor: 0,
      postProcessPerUnit: 0,
      setupPerLine: 0,
      paymentFeeReservePct: 0,
      minLinePrice: 0,
      machineRatePerHour: 0,
      materialPricePerKg: 1_100,
    };
    // 3 000 g × 1.1 = 3 300 exactly (float gives 3300.0000000000005)
    expect(
      computeLinePrice({ weightGrams: 3_000, printSeconds: 0, quantity: 1 }, { ...p, roundingStepIdr: 100 }),
    ).toBe(3_300);
  });

  it('rejects invalid input', () => {
    expect(() => computeLinePrice({ weightGrams: -1, printSeconds: 0, quantity: 1 }, params)).toThrow(
      RangeError,
    );
    expect(() => computeLinePrice({ weightGrams: 1, printSeconds: Number.NaN, quantity: 1 }, params)).toThrow(
      RangeError,
    );
    expect(() => computeLinePrice({ weightGrams: 1, printSeconds: 1, quantity: 0 }, params)).toThrow(
      RangeError,
    );
    expect(() => computeLinePrice({ weightGrams: 1, printSeconds: 1, quantity: 1.5 }, params)).toThrow(
      RangeError,
    );
    expect(() =>
      computeLinePrice({ weightGrams: 1, printSeconds: 1, quantity: 1 }, { ...params, roundingStepIdr: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      computeLinePrice(
        { weightGrams: 1, printSeconds: 1, quantity: 1 },
        { ...params, timeCorrectionFactor: 0 },
      ),
    ).toThrow(RangeError);
    expect(() =>
      computeLinePrice(
        {
          weightGrams: 1,
          printSeconds: 1,
          quantity: 1,
          slots: [{ weightGrams: -1, materialPricePerKg: 200_000 }],
        },
        params,
      ),
    ).toThrow(RangeError);
    expect(() =>
      computeLinePrice(
        {
          weightGrams: 1,
          printSeconds: 1,
          quantity: 1,
          slots: [{ weightGrams: 5, materialPricePerKg: -100 }],
        },
        params,
      ),
    ).toThrow(RangeError);
  });

  it('prices multi-filament slots by each slot weight and materialPricePerKg', () => {
    const single = computeLinePrice({ weightGrams: 28.27, printSeconds: 4_847, quantity: 1 }, params);
    const samePriceSlots = computeLinePrice(
      {
        weightGrams: 28.27,
        printSeconds: 4_847,
        quantity: 1,
        slots: [
          { weightGrams: 17.22, materialPricePerKg: params.materialPricePerKg },
          { weightGrams: 11.05, materialPricePerKg: params.materialPricePerKg },
        ],
      },
      params,
    );
    expect(samePriceSlots).toBe(single);

    // 17.22 * 200 + 11.05 * 320 = 3444 + 3536 = 6980; * 1.1 = 7678
    // machine: (4847 / 3600) * 9000 = 12117.5; + F 2000 + S 5000 = 26795.5; * 1.007 = 26983.0685 -> ceil 500 = 27000
    expect(
      computeLinePrice(
        {
          weightGrams: 28.27,
          printSeconds: 4_847,
          quantity: 1,
          slots: [
            { weightGrams: 17.22, materialPricePerKg: 200_000 },
            { weightGrams: 11.05, materialPricePerKg: 320_000 },
          ],
        },
        params,
      ),
    ).toBe(27_000);
  });
});
