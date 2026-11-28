import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { generateInvoicePdf } from './pdf.ts';

describe('generateInvoicePdf', () => {
  it('produces a valid non-empty PDF document with order details', async () => {
    const bytes = await generateInvoicePdf({
      orderNumber: 'PLX-20261129-0001',
      paidAt: new Date('2026-11-29T04:00:00Z'),
      customerName: 'Siti Aminah',
      customerEmail: 'siti@example.com',
      shippingAddress: 'Jl. Basuki Rahmat 10, Tuban, Jawa Timur 62312',
      shippingService: 'J&T EZ',
      items: [
        {
          title: 'Stand HP Meja P1S',
          spec: 'PLA · Standar · Hitam Matte',
          quantity: 2,
          unitPriceIdr: 31_900,
          lineTotalIdr: 61_000,
        },
      ],
      subtotalIdr: 61_000,
      shippingCostIdr: 12_000,
      totalIdr: 73_000,
    });

    const header = new TextDecoder().decode(bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(1);
  });
});
