export type Locale = 'id' | 'en';
export type AuthEmailKind = 'verify' | 'reset';

/** The page that started the flow decides the language: its callback path starts with `/en/` for English. */
export function localeFromUrl(url: string): Locale {
  try {
    const u = new URL(url);
    const back = u.searchParams.get('callbackURL') ?? u.searchParams.get('redirectTo') ?? '';
    return back === '/en' || back.startsWith('/en/') ? 'en' : 'id';
  } catch {
    return 'id';
  }
}

const COPY = {
  verify: {
    id: {
      subject: 'Verifikasi email Taktils',
      greeting: 'Halo',
      body: 'Konfirmasi alamat email ini supaya kamu bisa checkout di Taktils.',
      action: 'Verifikasi email',
      footer: 'Tautan berlaku 1 jam. Abaikan email ini bila kamu tidak mendaftar.',
    },
    en: {
      subject: 'Verify your Taktils email',
      greeting: 'Hi',
      body: 'Confirm this email address so you can check out on Taktils.',
      action: 'Verify email',
      footer: 'The link is valid for 1 hour. Ignore this email if you did not sign up.',
    },
  },
  reset: {
    id: {
      subject: 'Atur ulang kata sandi Taktils',
      greeting: 'Halo',
      body: 'Kami menerima permintaan untuk mengatur ulang kata sandi akunmu.',
      action: 'Atur ulang kata sandi',
      footer:
        'Tautan berlaku 1 jam. Abaikan email ini bila kamu tidak memintanya; kata sandimu tidak berubah.',
    },
    en: {
      subject: 'Reset your Taktils password',
      greeting: 'Hi',
      body: 'We received a request to reset the password of your account.',
      action: 'Reset password',
      footer:
        'The link is valid for 1 hour. Ignore this email if you did not ask for it; your password stays the same.',
    },
  },
} as const;

const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/** Plain transactional mail: text first, a minimal HTML twin with one link. */
export function authEmail(kind: AuthEmailKind, locale: Locale, url: string, name: string) {
  const c = COPY[kind][locale];
  const who = name.trim() || (locale === 'id' ? 'pelanggan' : 'there');
  const text = `${c.greeting} ${who},\n\n${c.body}\n\n${c.action}: ${url}\n\n${c.footer}\n\nTaktils · taktils.com\n`;
  const html = `<!doctype html><html lang="${locale}"><body style="font-family:system-ui,sans-serif;line-height:1.5">
<p>${c.greeting} ${escapeHtml(who)},</p><p>${c.body}</p>
<p><a href="${escapeHtml(url)}">${c.action}</a></p>
<p style="color:#555">${c.footer}</p><p>Taktils · taktils.com</p></body></html>`;
  return { subject: c.subject, text, html };
}
