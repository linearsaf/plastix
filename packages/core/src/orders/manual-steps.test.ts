import { describe, expect, it } from 'vitest';
import { manualStepsFor, normalizeAwb } from './manual-steps.ts';
import { ORDER_STATUSES } from './state-machine.ts';

describe('manualStepsFor (M9-Q1)', () => {
  it('lets staff cancel only before printing starts', () => {
    expect(manualStepsFor('awaiting_payment')).toEqual(['cancel']);
    expect(manualStepsFor('paid')).toEqual(['cancel']);
    expect(manualStepsFor('queued')).toEqual(['cancel']);
  });

  it('leaves printing to the production queue', () => {
    expect(manualStepsFor('printing')).toEqual([]);
  });

  it('walks QC → packed → shipped → completed by hand', () => {
    expect(manualStepsFor('qc')).toEqual(['qc_pass']);
    expect(manualStepsFor('packed')).toEqual(['ship']);
    expect(manualStepsFor('shipped')).toEqual(['complete']);
  });

  it('has nothing left for finished orders', () => {
    expect(manualStepsFor('completed')).toEqual([]);
    expect(manualStepsFor('cancelled')).toEqual([]);
  });

  it('covers every status', () => {
    for (const s of ORDER_STATUSES) expect(Array.isArray(manualStepsFor(s))).toBe(true);
  });
});

describe('normalizeAwb', () => {
  it('uppercases and strips spaces and dashes', () => {
    expect(normalizeAwb(' jp 1234-567890 ')).toBe('JP1234567890');
  });

  it('accepts numeric J&T receipts', () => {
    expect(normalizeAwb('012345678901')).toBe('012345678901');
  });

  it('rejects empty, too short, too long, or odd characters', () => {
    expect(normalizeAwb('')).toBeNull();
    expect(normalizeAwb('JP123')).toBeNull();
    expect(normalizeAwb('JP12345678901234567890')).toBeNull();
    expect(normalizeAwb('JP12345/67890')).toBeNull();
  });
});
