import type { MailMessage } from './mailer.ts';
import type { OrderEmailLocale } from './order-emails.ts';

const escapeHtml = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/** Confirms a self-service account deletion (PRD §8, M9-Q5): nothing is deleted until the link is used. */
export function accountDeletionEmail(input: {
  to: string;
  locale: OrderEmailLocale;
  customerName: string;
  confirmUrl: string;
  expiresMinutes: number;
}): MailMessage {
  const en = input.locale === 'en';
  const greeting = en ? `Hi ${input.customerName},` : `Halo ${input.customerName},`;
  const lines = en
    ? [
        'We received a request to delete your Taktils account.',
        `Open the link below within ${input.expiresMinutes} minutes to confirm. Your files, addresses and sign-in will be deleted; paid orders and their invoices stay as financial records, without your name, email or street address.`,
        'If you did not ask for this, ignore this email: nothing changes.',
      ]
    : [
        'Kami menerima permintaan untuk menghapus akun Taktils kamu.',
        `Buka tautan di bawah dalam ${input.expiresMinutes} menit untuk mengonfirmasi. File, alamat, dan akses masuk kamu akan dihapus; pesanan lunas beserta invoice tetap disimpan sebagai catatan keuangan, tanpa nama, email, atau alamat jalan.`,
        'Kalau kamu tidak memintanya, abaikan email ini: tidak ada yang berubah.',
      ];
  const cta = en ? 'Confirm account deletion' : 'Konfirmasi hapus akun';
  return {
    to: input.to,
    subject: en ? 'Confirm: delete your Taktils account' : 'Konfirmasi: hapus akun Taktils',
    text: [greeting, '', ...lines, '', `${cta}: ${input.confirmUrl}`].join('\n'),
    html: `<p>${escapeHtml(greeting)}</p>${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}<p><a href="${escapeHtml(input.confirmUrl)}">${escapeHtml(cta)}</a></p>`,
  };
}
