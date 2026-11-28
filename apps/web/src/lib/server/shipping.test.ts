import { describe, expect, it } from 'vitest';
import { calculateCartParcel, quoteJntRates, searchShippingDestinations } from './shipping.ts';

describe('shipping service', () => {
  it('calculates parcel billable weight using actual + packaging vs volumetric (ADR 0004)', () => {
    // Small dense part: actual wins (100g filament + 100g box > small volumetric)
    const dense = calculateCartParcel([{ weightG: 100, quantity: 1, dimensionsMm: [40, 40, 20] }], {
      packagingWeightG: 100,
      packagingPaddingMm: 20,
    });
    expect(dense.billableWeightGrams).toBe(200);

    // Light large hollow frame: volumetric wins ((200+40)*(200+40)*(100+40)/6000 > actual)
    const bulky = calculateCartParcel([{ weightG: 20, quantity: 1, dimensionsMm: [200, 200, 100] }], {
      packagingWeightG: 100,
      packagingPaddingMm: 20,
    });
    expect(bulky.billableWeightGrams).toBe(1344);
  });

  it('returns fallback destinations and J&T services in non-production without API key', async () => {
    const dests = await searchShippingDestinations('Jakarta');
    expect(dests.length).toBeGreaterThanOrEqual(1);
    const rates = await quoteJntRates('10110', 800);
    expect(rates.every((r) => r.courier === 'jnt')).toBe(true);
    expect(rates.map((r) => r.service)).toEqual(expect.arrayContaining(['EZ', 'JND']));
  });
});
