import type { MailMessage } from './mailer.ts';
import type { OrderEmailLocale } from './order-emails.ts';

const formatIdr = (amount: number): string =>
  `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(amount))}`;

const escapeHtml = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

const formatDate = (date: Date, locale: OrderEmailLocale): string =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
    dateStyle: 'medium',
    timeZone: 'Asia/Jakarta',
  }).format(date);

type Base = { to: string; locale: OrderEmailLocale; customerName: string; fileName: string };

function compose(
  input: Base,
  subject: string,
  lines: string[],
  cta: { label: string; url: string },
): MailMessage {
  const greeting = input.locale === 'en' ? `Hi ${input.customerName},` : `Halo ${input.customerName},`;
  const text = [greeting, '', ...lines, '', `${cta.label}: ${cta.url}`].join('\n');
  const html = `<p>${escapeHtml(greeting)}</p>${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}<p><a href="${escapeHtml(cta.url)}">${escapeHtml(cta.label)}</a></p>`;
  return { to: input.to, subject, text, html };
}

/** The reviewer priced a file that failed the automatic checks; it can now be checked out. */
export function reviewApprovedEmail(
  input: Base & { unitPriceIdr: number; expiresAt: Date; cartUrl: string },
): MailMessage {
  const en = input.locale === 'en';
  const price = formatIdr(input.unitPriceIdr);
  const until = formatDate(input.expiresAt, input.locale);
  return compose(
    input,
    en
      ? `Your file was approved for printing — ${input.fileName}`
      : `File kamu disetujui untuk dicetak — ${input.fileName}`,
    [
      en
        ? `We reviewed ${input.fileName} by hand and can print it for ${price} per unit.`
        : `Kami sudah meninjau ${input.fileName} secara manual dan bisa mencetaknya seharga ${price} per unit.`,
      en ? `This price holds until ${until}.` : `Harga ini berlaku sampai ${until}.`,
    ],
    { label: en ? 'Go to cart' : 'Buka keranjang', url: input.cartUrl },
  );
}

/** The reviewer could not print the file; the reason helps the customer fix and re-upload it. */
export function reviewRejectedEmail(input: Base & { reason: string; uploadUrl: string }): MailMessage {
  const en = input.locale === 'en';
  return compose(
    input,
    en ? `We could not print ${input.fileName}` : `Kami tidak bisa mencetak ${input.fileName}`,
    [
      en
        ? `We reviewed ${input.fileName} by hand and cannot print it as it is.`
        : `Kami sudah meninjau ${input.fileName} secara manual dan belum bisa mencetaknya.`,
      en ? `Reason: ${input.reason}` : `Alasan: ${input.reason}`,
      en
        ? 'You can fix the model and upload it again.'
        : 'Kamu bisa memperbaiki model lalu mengunggahnya lagi.',
    ],
    { label: en ? 'Upload again' : 'Unggah ulang', url: input.uploadUrl },
  );
}
