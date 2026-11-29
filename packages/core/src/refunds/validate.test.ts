import { describe, expect, it } from 'vitest';
import { isFullyRefunded, refundableIdr, validateRefund } from './validate.ts';

// 29 Nov 2026 10:00 Jakarta = 03:00 UTC
const now = new Date('2026-11-29T03:00:00Z');
const ctx = { paidTotalIdr: 150_000, refundedSoFarIdr: 50_000, now };

describe('refundableIdr', () => {
  it('is what was paid minus earlier refunds, never negative', () => {
    expect(refundableIdr(150_000, 50_000)).toBe(100_000);
    expect(refundableIdr(150_000, 200_000)).toBe(0);
  });

  it('marks an order fully refunded once refunds reach the paid total', () => {
    expect(isFullyRefunded(150_000, 150_000)).toBe(true);
    expect(isFullyRefunded(150_000, 100_000)).toBe(false);
    expect(isFullyRefunded(0, 0)).toBe(false);
  });
});

describe('validateRefund (PRD §9)', () => {
  const ok = { amountIdr: 100_000, reason: 'Pelanggan batal sebelum cetak', transferDate: '2026-11-29' };

  it('accepts a refund up to the refundable remainder on or before today in Jakarta', () => {
    expect(validateRefund(ok, ctx)).toEqual({ ok: true });
    expect(validateRefund({ ...ok, amountIdr: 1, transferDate: '2026-11-01' }, ctx)).toEqual({ ok: true });
  });

  it('rejects amounts that are not whole rupiah, zero, or above the remainder', () => {
    expect(validateRefund({ ...ok, amountIdr: 10.5 }, ctx)).toEqual({
      ok: false,
      errors: ['amount_invalid'],
    });
    expect(validateRefund({ ...ok, amountIdr: 0 }, ctx)).toEqual({ ok: false, errors: ['amount_invalid'] });
    expect(validateRefund({ ...ok, amountIdr: 100_001 }, ctx)).toEqual({
      ok: false,
      errors: ['amount_exceeds_refundable'],
    });
  });

  it('requires a reason', () => {
    expect(validateRefund({ ...ok, reason: '   ' }, ctx)).toEqual({ ok: false, errors: ['reason_required'] });
  });

  it('rejects malformed dates and dates after today in Jakarta', () => {
    expect(validateRefund({ ...ok, transferDate: '29/11/2026' }, ctx)).toEqual({
      ok: false,
      errors: ['transfer_date_invalid'],
    });
    expect(validateRefund({ ...ok, transferDate: '2026-02-30' }, ctx)).toEqual({
      ok: false,
      errors: ['transfer_date_invalid'],
    });
    expect(validateRefund({ ...ok, transferDate: '2026-11-30' }, ctx)).toEqual({
      ok: false,
      errors: ['transfer_date_in_future'],
    });
  });

  it('uses the Jakarta calendar, not UTC', () => {
    // 29 Nov 23:30 UTC is already 30 Nov in Jakarta.
    const late = { ...ctx, now: new Date('2026-11-29T23:30:00Z') };
    expect(validateRefund({ ...ok, transferDate: '2026-11-30' }, late)).toEqual({ ok: true });
  });

  it('reports nothing refundable before other errors', () => {
    expect(validateRefund(ok, { ...ctx, refundedSoFarIdr: 150_000 })).toEqual({
      ok: false,
      errors: ['nothing_refundable'],
    });
  });

  it('collects every problem at once', () => {
    expect(validateRefund({ amountIdr: -5, reason: '', transferDate: 'x' }, ctx)).toEqual({
      ok: false,
      errors: ['amount_invalid', 'reason_required', 'transfer_date_invalid'],
    });
  });
});
