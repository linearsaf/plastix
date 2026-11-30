import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

export interface InvoiceLineItem {
  title: string;
  spec: string;
  quantity: number;
  unitPriceIdr: number;
  lineTotalIdr: number;
}

export interface InvoiceData {
  orderNumber: string;
  paidAt: Date;
  customerName: string;
  customerEmail: string;
  shippingAddress: string;
  shippingService: string;
  items: InvoiceLineItem[];
  subtotalIdr: number;
  shippingCostIdr: number;
  totalIdr: number;
}

const formatIdr = (amount: number): string =>
  `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(amount))}`;

const safeText = (value: string): string => value.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');

/**
 * Generates an official PDF invoice/receipt for a paid order (PRD §8, Q28).
 */
export async function generateInvoicePdf(invoice: InvoiceData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4 portrait
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const ink = rgb(0.09, 0.11, 0.13);
  const soft = rgb(0.34, 0.43, 0.5);
  const line = rgb(0.84, 0.89, 0.92);
  const accent = rgb(0.89, 0, 0.17);

  let y = 785;
  page.drawText('TAKTILS', { x: 48, y, size: 22, font: bold, color: ink });
  page.drawText('INVOICE / KWITANSI', { x: 390, y: y + 4, size: 13, font: bold, color: accent });

  y -= 20;
  page.drawText('taktils.com - Layanan Cetak 3D FDM', { x: 48, y, size: 10, font: regular, color: soft });
  page.drawText(safeText(`No: ${invoice.orderNumber}`), {
    x: 390,
    y,
    size: 10,
    font: bold,
    color: ink,
  });

  y -= 14;
  const paidDate = invoice.paidAt.toISOString().slice(0, 10);
  page.drawText(`Tanggal Lunas / Paid: ${paidDate}`, { x: 390, y, size: 9.5, font: regular, color: soft });

  y -= 18;
  page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 1, color: line });

  y -= 24;
  page.drawText('PELANGGAN & TUJUAN KIRIM', { x: 48, y, size: 9, font: bold, color: soft });
  y -= 16;
  page.drawText(safeText(`${invoice.customerName} (${invoice.customerEmail})`), {
    x: 48,
    y,
    size: 10.5,
    font: bold,
    color: ink,
  });
  y -= 14;
  for (const chunk of safeText(invoice.shippingAddress).match(/.{1,78}(\s|$)/g) ?? [
    safeText(invoice.shippingAddress),
  ]) {
    page.drawText(chunk.trim(), { x: 48, y, size: 9.5, font: regular, color: soft });
    y -= 13;
  }

  y -= 16;
  page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 1, color: line });
  y -= 16;
  page.drawText('ITEM', { x: 48, y, size: 9, font: bold, color: soft });
  page.drawText('QTY', { x: 350, y, size: 9, font: bold, color: soft });
  page.drawText('HARGA', { x: 400, y, size: 9, font: bold, color: soft });
  page.drawText('TOTAL', { x: 478, y, size: 9, font: bold, color: soft });
  y -= 8;
  page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 0.75, color: line });

  for (const item of invoice.items) {
    y -= 20;
    if (y < 140) break;
    page.drawText(safeText(item.title.slice(0, 46)), { x: 48, y, size: 10, font: bold, color: ink });
    page.drawText(String(item.quantity), { x: 355, y, size: 10, font: regular, color: ink });
    page.drawText(formatIdr(item.unitPriceIdr), { x: 400, y, size: 9.5, font: regular, color: soft });
    page.drawText(formatIdr(item.lineTotalIdr), { x: 478, y, size: 10, font: bold, color: ink });
    y -= 13;
    page.drawText(safeText(item.spec.slice(0, 62)), { x: 48, y, size: 8.5, font: regular, color: soft });
  }

  y -= 18;
  page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: 1, color: line });
  y -= 20;
  page.drawText('Subtotal Produk', { x: 340, y, size: 10, font: regular, color: soft });
  page.drawText(formatIdr(invoice.subtotalIdr), { x: 478, y, size: 10, font: regular, color: ink });

  y -= 16;
  page.drawText(safeText(`Ongkir (${invoice.shippingService})`), {
    x: 340,
    y,
    size: 10,
    font: regular,
    color: soft,
  });
  page.drawText(formatIdr(invoice.shippingCostIdr), { x: 478, y, size: 10, font: regular, color: ink });

  y -= 20;
  page.drawText('TOTAL LUNAS', { x: 340, y, size: 11.5, font: bold, color: ink });
  page.drawText(formatIdr(invoice.totalIdr), { x: 478, y, size: 11.5, font: bold, color: accent });

  page.drawText('Dokumen sah dibuat otomatis oleh sistem Taktils (taktils.com).', {
    x: 48,
    y: 48,
    size: 8.5,
    font: regular,
    color: soft,
  });

  return doc.save();
}
