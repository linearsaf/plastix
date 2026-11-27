import { describe, expect, it } from 'vitest';
import { isQuoteValid, quoteExpiresAt } from './validity.ts';

describe('quote validity', () => {
  const created = new Date('2026-11-27T10:00:00+07:00');

  it('expires exactly validityDays after creation', () => {
    expect(quoteExpiresAt(created, 7).toISOString()).toBe('2026-12-04T03:00:00.000Z');
  });

  it('is valid up to but not including the expiry instant', () => {
    expect(isQuoteValid(created, new Date('2026-12-04T09:59:59+07:00'), 7)).toBe(true);
    expect(isQuoteValid(created, new Date('2026-12-04T10:00:00+07:00'), 7)).toBe(false);
  });

  it('rejects a non-positive or non-integer validity', () => {
    expect(() => quoteExpiresAt(created, 0)).toThrow(RangeError);
    expect(() => quoteExpiresAt(created, 1.5)).toThrow(RangeError);
  });
});
