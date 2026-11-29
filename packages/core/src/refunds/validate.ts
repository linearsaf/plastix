/** Manual refunds (PRD §8–9, Q17): Saf transfers the money, then records it here. */
export type RefundInput = {
  amountIdr: number;
  reason: string;
  /** `YYYY-MM-DD`, the Jakarta date of the bank transfer. */
  transferDate: string;
};

export type RefundContext = { paidTotalIdr: number; refundedSoFarIdr: number; now: Date };

export type RefundError =
  | 'nothing_refundable'
  | 'amount_invalid'
  | 'amount_exceeds_refundable'
  | 'reason_required'
  | 'transfer_date_invalid'
  | 'transfer_date_in_future';

export type RefundVerdict = { ok: true } | { ok: false; errors: RefundError[] };

export function refundableIdr(paidTotalIdr: number, refundedSoFarIdr: number): number {
  return Math.max(0, paidTotalIdr - refundedSoFarIdr);
}

export function isFullyRefunded(paidTotalIdr: number, refundedSoFarIdr: number): boolean {
  return paidTotalIdr > 0 && refundedSoFarIdr >= paidTotalIdr;
}

const jakartaDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);

function isCalendarDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function validateRefund(input: RefundInput, ctx: RefundContext): RefundVerdict {
  const remaining = refundableIdr(ctx.paidTotalIdr, ctx.refundedSoFarIdr);
  if (remaining === 0) return { ok: false, errors: ['nothing_refundable'] };

  const errors: RefundError[] = [];
  if (!Number.isInteger(input.amountIdr) || input.amountIdr < 1) errors.push('amount_invalid');
  else if (input.amountIdr > remaining) errors.push('amount_exceeds_refundable');
  if (input.reason.trim() === '') errors.push('reason_required');
  if (!isCalendarDate(input.transferDate)) errors.push('transfer_date_invalid');
  // ISO dates compare correctly as strings.
  else if (input.transferDate > jakartaDate(ctx.now)) errors.push('transfer_date_in_future');

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
