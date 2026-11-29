import { describe, expect, it } from 'vitest';
import {
  availableGrams,
  isFilamentAvailable,
  isStockCritical,
  reservationsFor,
  splitActualWeight,
} from './availability.ts';

const spool = (stockGrams: number, reservedGrams = 0, minThresholdGrams = 200, isActive = true) => ({
  stockGrams,
  reservedGrams,
  minThresholdGrams,
  isActive,
});

describe('availability (M9-Q3)', () => {
  it('subtracts reservations and never goes below zero', () => {
    expect(availableGrams(spool(1000, 300))).toBe(700);
    expect(availableGrams(spool(100, 300))).toBe(0);
  });

  it('hides a colour once stock minus reservations reaches zero', () => {
    expect(isFilamentAvailable(spool(1000, 300))).toBe(true);
    expect(isFilamentAvailable(spool(300, 300))).toBe(false);
    expect(isFilamentAvailable(spool(1000, 0, 200, false))).toBe(false);
  });

  it('flags active spools below their threshold as critical', () => {
    expect(isStockCritical(spool(500, 350, 200))).toBe(true);
    expect(isStockCritical(spool(500, 300, 200))).toBe(false);
    expect(isStockCritical(spool(0, 0, 200, false))).toBe(false);
  });
});

describe('reservationsFor', () => {
  it('reserves the whole line on the single filament, rounded up', () => {
    expect(
      reservationsFor({
        filamentId: 'pla-hitam',
        slotFilamentIds: [],
        slotWeightsGrams: [],
        quantity: 2,
        lineWeightG: 40.2,
      }),
    ).toEqual({ 'pla-hitam': 41 });
  });

  it('reserves per AMS slot weight times quantity, merging repeated filaments', () => {
    expect(
      reservationsFor({
        filamentId: 'pla-hitam',
        slotFilamentIds: ['pla-hitam', 'pla-merah', 'pla-hitam'],
        slotWeightsGrams: [10, 5.5, 2],
        quantity: 3,
        lineWeightG: 52.5,
      }),
    ).toEqual({ 'pla-hitam': 36, 'pla-merah': 17 });
  });

  it('falls back to the first slot when per-slot weights are missing', () => {
    expect(
      reservationsFor({
        filamentId: null,
        slotFilamentIds: ['petg-bening', 'petg-hitam'],
        slotWeightsGrams: [],
        quantity: 1,
        lineWeightG: 12,
      }),
    ).toEqual({ 'petg-bening': 12 });
  });

  it('reserves nothing without a filament or weight', () => {
    expect(
      reservationsFor({
        filamentId: null,
        slotFilamentIds: [],
        slotWeightsGrams: [],
        quantity: 1,
        lineWeightG: 9,
      }),
    ).toEqual({});
    expect(
      reservationsFor({
        filamentId: 'pla',
        slotFilamentIds: [],
        slotWeightsGrams: [],
        quantity: 1,
        lineWeightG: 0,
      }),
    ).toEqual({});
  });
});

describe('splitActualWeight', () => {
  it('splits the measured weight in proportion to the reservation, keeping the total', () => {
    const split = splitActualWeight({ a: 30, b: 10 }, 50);
    expect(split).toEqual({ a: 38, b: 12 });
    expect(Object.values(split).reduce((x, y) => x + y, 0)).toBe(50);
  });

  it('puts everything on one filament when only one was reserved', () => {
    expect(splitActualWeight({ a: 30 }, 27.4)).toEqual({ a: 28 });
  });

  it('returns nothing when nothing was reserved', () => {
    expect(splitActualWeight({}, 20)).toEqual({});
  });

  it('rejects a negative or non-finite weight', () => {
    expect(() => splitActualWeight({ a: 1 }, -1)).toThrow(RangeError);
    expect(() => splitActualWeight({ a: 1 }, Number.NaN)).toThrow(RangeError);
  });
});
