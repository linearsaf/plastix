import { describe, expect, it } from 'vitest';
import { orderCancelledEmail, orderRefundedEmail, orderShippedEmail } from './order-status-emails.ts';

const base = {
  to: 'a@example.com',
  customerName: 'Budi',
  orderNumber: 'PLX-20261129-0001',
  orderUrl: 'https://plastix.id/pesanan/PLX-20261129-0001',
};

describe('order status emails (M9)', () => {
  it('sends the J&T receipt number when an order ships, in both languages', () => {
    const id = orderShippedEmail({ ...base, locale: 'id', awbNumber: 'JP1234567890', serviceCode: 'EZ' });
    expect(id.subject).toContain('dikirim');
    expect(id.text).toContain('JP1234567890');
    expect(id.text).toContain('J&T EZ');
    const en = orderShippedEmail({ ...base, locale: 'en', awbNumber: 'JP1234567890', serviceCode: null });
    expect(en.subject).toContain('shipped');
    expect(en.html).toContain('J&amp;T');
  });

  it('explains a cancellation and says whether a refund follows', () => {
    const unpaid = orderCancelledEmail({ ...base, locale: 'id', reason: 'Stok habis', refundPending: false });
    expect(unpaid.text).toContain('Stok habis');
    expect(unpaid.text).not.toContain('refund');
    const paid = orderCancelledEmail({ ...base, locale: 'en', reason: 'Out of stock', refundPending: true });
    expect(paid.text).toContain('refund');
  });

  it('confirms a manual refund with amount, transfer date and reason', () => {
    const msg = orderRefundedEmail({
      ...base,
      locale: 'id',
      amountIdr: 75_000,
      transferDate: '2026-11-29',
      reason: 'Pesanan dibatalkan <segera>',
      fullyRefunded: true,
    });
    expect(msg.subject).toContain('Refund');
    expect(msg.text).toContain('Rp 75.000');
    expect(msg.text).toContain('29');
    expect(msg.html).toContain('&lt;segera&gt;');
  });
});
