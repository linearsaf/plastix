import type { MailMessage } from './mailer.ts';

export type OrderEmailLocale = 'id' | 'en';

const formatIdr = (amount: number): string =>
  `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(amount))}`;

const formatWib = (date: Date, locale: OrderEmailLocale): string =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);

const escapeHtml = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

export function orderAwaitingPaymentEmail(input: {
  to: string;
  locale: OrderEmailLocale;
  customerName: string;
  orderNumber: string;
  totalIdr: number;
  expiresAt: Date;
  paymentUrl: string;
  vaNumber?: string | null | undefined;
}): MailMessage {
  const en = input.locale === 'en';
  const total = formatIdr(input.totalIdr);
  const exp = formatWib(input.expiresAt, input.locale);
  const subject = en
    ? `Complete payment for Taktils order ${input.orderNumber}`
    : `Selesaikan pembayaran pesanan Taktils ${input.orderNumber}`;
  const greeting = en ? `Hi ${input.customerName},` : `Halo ${input.customerName},`;
  const lead = en
    ? `Order ${input.orderNumber} (${total}) has been created. Complete payment before ${exp} WIB.`
    : `Pesanan ${input.orderNumber} (${total}) telah dibuat. Selesaikan pembayaran sebelum ${exp} WIB.`;
  const vaLine = input.vaNumber
    ? en
      ? `Virtual Account: ${input.vaNumber}`
      : `Nomor Virtual Account: ${input.vaNumber}`
    : '';
  const ctaLabel = en ? 'Open payment page' : 'Buka halaman pembayaran';

  const text = [greeting, '', lead, vaLine, '', `${ctaLabel}: ${input.paymentUrl}`]
    .filter((l, i, arr) => l !== '' || arr[i - 1] !== '')
    .join('\n');

  const html = `<p>${escapeHtml(greeting)}</p><p>${escapeHtml(lead)}</p>${
    vaLine ? `<p><strong>${escapeHtml(vaLine)}</strong></p>` : ''
  }<p><a href="${escapeHtml(input.paymentUrl)}">${escapeHtml(ctaLabel)}</a></p>`;

  return { to: input.to, subject, text, html };
}

export function orderPaidEmail(input: {
  to: string;
  locale: OrderEmailLocale;
  customerName: string;
  orderNumber: string;
  totalIdr: number;
  estimatedShipDate: string;
  orderUrl: string;
  invoicePdf: Uint8Array;
}): MailMessage {
  const en = input.locale === 'en';
  const total = formatIdr(input.totalIdr);
  const subject = en
    ? `Payment received — Taktils order ${input.orderNumber}`
    : `Pembayaran diterima — Pesanan Taktils ${input.orderNumber}`;
  const greeting = en ? `Hi ${input.customerName},` : `Halo ${input.customerName},`;
  const lead = en
    ? `Thank you! Payment of ${total} for order ${input.orderNumber} is confirmed and queued for printing on Bambu Lab P1S.`
    : `Terima kasih! Pembayaran sebesar ${total} untuk pesanan ${input.orderNumber} sudah dikonfirmasi dan masuk antrean cetak Bambu Lab P1S.`;
  const etaLine = en
    ? `Estimated ship date: ${input.estimatedShipDate}`
    : `Estimasi kirim: ${input.estimatedShipDate}`;
  const note = en
    ? 'Your official PDF invoice is attached to this email.'
    : 'Invoice PDF resmi terlampir pada email ini.';
  const ctaLabel = en ? 'Track order' : 'Pantau pesanan';

  const text = `${greeting}\n\n${lead}\n${etaLine}\n${note}\n\n${ctaLabel}: ${input.orderUrl}`;
  const html = `<p>${escapeHtml(greeting)}</p><p>${escapeHtml(lead)}</p><p>${escapeHtml(etaLine)}</p><p>${escapeHtml(note)}</p><p><a href="${escapeHtml(input.orderUrl)}">${escapeHtml(ctaLabel)}</a></p>`;

  return {
    to: input.to,
    subject,
    text,
    html,
    attachments: [
      {
        filename: `invoice-${input.orderNumber}.pdf`,
        content: input.invoicePdf,
        contentType: 'application/pdf',
      },
    ],
  };
}

export function orderExpiredEmail(input: {
  to: string;
  locale: OrderEmailLocale;
  customerName: string;
  orderNumber: string;
  totalIdr: number;
  libraryUrl: string;
}): MailMessage {
  const en = input.locale === 'en';
  const total = formatIdr(input.totalIdr);
  const subject = en
    ? `Order expired — Taktils ${input.orderNumber}`
    : `Pesanan dibatalkan otomatis — Taktils ${input.orderNumber}`;
  const greeting = en ? `Hi ${input.customerName},` : `Halo ${input.customerName},`;
  const body = en
    ? `Payment time (24 hours) for order ${input.orderNumber} (${total}) has expired, so the order has been cancelled automatically.`
    : `Batas waktu pembayaran 24 jam untuk pesanan ${input.orderNumber} (${total}) telah berakhir, sehingga pesanan dibatalkan otomatis.`;
  const cta = en ? 'Browse Library' : 'Kembali ke Library';

  return {
    to: input.to,
    subject,
    text: `${greeting}\n\n${body}\n\n${cta}: ${input.libraryUrl}`,
    html: `<p>${escapeHtml(greeting)}</p><p>${escapeHtml(body)}</p><p><a href="${escapeHtml(input.libraryUrl)}">${escapeHtml(cta)}</a></p>`,
  };
}
