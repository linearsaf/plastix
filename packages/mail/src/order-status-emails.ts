import type { MailMessage } from './mailer.ts';
import type { OrderEmailLocale } from './order-emails.ts';

const formatIdr = (amount: number): string =>
  `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(amount))}`;

const escapeHtml = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/** `YYYY-MM-DD` → "29 Nov 2026" / "Nov 29, 2026", read as a calendar date (no time zone shift). */
const formatDate = (isoDate: string, locale: OrderEmailLocale): string =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`));

type Base = {
  to: string;
  locale: OrderEmailLocale;
  customerName: string;
  orderNumber: string;
  orderUrl: string;
};

function compose(input: Base, subject: string, lines: string[], cta: string): MailMessage {
  const greeting = input.locale === 'en' ? `Hi ${input.customerName},` : `Halo ${input.customerName},`;
  const body = lines.filter((l) => l !== '');
  const text = [greeting, '', ...body, '', `${cta}: ${input.orderUrl}`].join('\n');
  const html = `<p>${escapeHtml(greeting)}</p>${body.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}<p><a href="${escapeHtml(input.orderUrl)}">${escapeHtml(cta)}</a></p>`;
  return { to: input.to, subject, text, html };
}

export function orderShippedEmail(
  input: Base & { awbNumber: string; serviceCode: string | null },
): MailMessage {
  const en = input.locale === 'en';
  const service = input.serviceCode ? `J&T ${input.serviceCode}` : 'J&T Express';
  return compose(
    input,
    en
      ? `Your Taktils order ${input.orderNumber} has shipped`
      : `Pesanan Taktils ${input.orderNumber} sudah dikirim`,
    [
      en
        ? `Order ${input.orderNumber} is on its way with ${service}.`
        : `Pesanan ${input.orderNumber} sedang dalam perjalanan bersama ${service}.`,
      en ? `Receipt number: ${input.awbNumber}` : `Nomor resi: ${input.awbNumber}`,
    ],
    en ? 'Track order' : 'Pantau pesanan',
  );
}

export function orderCompletedEmail(input: Base): MailMessage {
  const en = input.locale === 'en';
  return compose(
    input,
    en
      ? `Your Taktils order ${input.orderNumber} was delivered`
      : `Pesanan Taktils ${input.orderNumber} sudah diterima`,
    [
      en
        ? `Order ${input.orderNumber} has been delivered. Thank you for printing with Taktils.`
        : `Pesanan ${input.orderNumber} sudah diterima. Terima kasih sudah mencetak di Taktils.`,
      en
        ? 'You can download the invoice and tap "Order again" on the order page.'
        : 'Invoice bisa diunduh dan tombol "Pesan lagi" tersedia di halaman pesanan.',
    ],
    en ? 'View order' : 'Lihat pesanan',
  );
}

export function orderCancelledEmail(input: Base & { reason: string; refundPending: boolean }): MailMessage {
  const en = input.locale === 'en';
  return compose(
    input,
    en
      ? `Taktils order ${input.orderNumber} was cancelled`
      : `Pesanan Taktils ${input.orderNumber} dibatalkan`,
    [
      en ? `We cancelled order ${input.orderNumber}.` : `Kami membatalkan pesanan ${input.orderNumber}.`,
      en ? `Reason: ${input.reason}` : `Alasan: ${input.reason}`,
      input.refundPending
        ? en
          ? 'Your payment will be returned by bank transfer; we will email you once the refund is sent.'
          : 'Pembayaran Anda akan dikembalikan lewat transfer bank; kami kirim email lagi setelah refund ditransfer.'
        : '',
    ],
    en ? 'View order' : 'Lihat pesanan',
  );
}

export function orderRefundedEmail(
  input: Base & { amountIdr: number; transferDate: string; reason: string; fullyRefunded: boolean },
): MailMessage {
  const en = input.locale === 'en';
  const amount = formatIdr(input.amountIdr);
  const date = formatDate(input.transferDate, input.locale);
  return compose(
    input,
    en ? `Refund sent for Taktils order ${input.orderNumber}` : `Refund pesanan Taktils ${input.orderNumber}`,
    [
      en
        ? `We transferred a refund of ${amount} on ${date}.`
        : `Kami sudah mentransfer refund sebesar ${amount} pada ${date}.`,
      en ? `Reason: ${input.reason}` : `Alasan: ${input.reason}`,
      input.fullyRefunded
        ? en
          ? 'This order is now fully refunded.'
          : 'Pesanan ini sudah direfund penuh.'
        : '',
    ],
    en ? 'View order' : 'Lihat pesanan',
  );
}
