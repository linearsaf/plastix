import { describe, expect, it } from 'vitest';
import { orderAwaitingPaymentEmail, orderExpiredEmail, orderPaidEmail } from './order-emails.ts';

describe('order emails', () => {
  it('builds bilingual awaiting payment, paid with PDF attachment, and expired emails', () => {
    const awaitId = orderAwaitingPaymentEmail({
      to: 'a@example.com',
      locale: 'id',
      customerName: 'Budi',
      orderNumber: 'PLX-20261129-0001',
      totalIdr: 50_000,
      expiresAt: new Date('2026-11-30T10:00:00Z'),
      paymentUrl: 'https://taktils.com/pesanan/PLX-20261129-0001',
      vaNumber: '700123456',
    });
    expect(awaitId.subject).toContain('Selesaikan pembayaran');
    expect(awaitId.text).toContain('700123456');

    const pdf = new Uint8Array([37, 80, 68, 70, 45]);
    const paidEn = orderPaidEmail({
      to: 'a@example.com',
      locale: 'en',
      customerName: 'Budi',
      orderNumber: 'PLX-20261129-0001',
      totalIdr: 50_000,
      estimatedShipDate: '2026-12-03',
      orderUrl: 'https://taktils.com/en/orders/PLX-20261129-0001',
      invoicePdf: pdf,
    });
    expect(paidEn.subject).toContain('Payment received');
    expect(paidEn.attachments?.[0]).toMatchObject({
      filename: 'invoice-PLX-20261129-0001.pdf',
      contentType: 'application/pdf',
    });

    const expId = orderExpiredEmail({
      to: 'a@example.com',
      locale: 'id',
      customerName: 'Budi',
      orderNumber: 'PLX-20261129-0001',
      totalIdr: 50_000,
      libraryUrl: 'https://taktils.com/library',
    });
    expect(expId.subject).toContain('dibatalkan otomatis');
  });
});
