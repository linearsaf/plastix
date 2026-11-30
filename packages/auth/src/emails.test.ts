import { describe, expect, it } from 'vitest';
import { authEmail, localeFromUrl } from './emails.ts';

describe('auth emails', () => {
  it('reads the locale from the callback URL', () => {
    expect(
      localeFromUrl('http://localhost:3000/api/auth/verify-email?token=x&callbackURL=%2Fen%2Faccount'),
    ).toBe('en');
    expect(localeFromUrl('http://localhost:3000/api/auth/verify-email?token=x&callbackURL=%2Fakun')).toBe(
      'id',
    );
    expect(
      localeFromUrl('http://localhost:3000/api/auth/reset-password/x?callbackURL=%2Fen%2Freset-password'),
    ).toBe('en');
    expect(localeFromUrl('not a url')).toBe('id');
  });

  it('writes Indonesian and English verification mail with the link in text and html', () => {
    const url = 'https://taktils.com/api/auth/verify-email?token=abc';
    const id = authEmail('verify', 'id', url, 'Rina');
    expect(id.subject).toBe('Verifikasi email Taktils');
    expect(id.text).toContain(url);
    expect(id.text).toContain('Rina');
    expect(id.html).toContain(`href="${url}"`);
    expect(authEmail('verify', 'en', url, 'Rina').subject).toBe('Verify your Taktils email');
    expect(authEmail('reset', 'id', url, 'Rina').subject).toBe('Atur ulang kata sandi Taktils');
    expect(authEmail('reset', 'en', url, 'Rina').subject).toBe('Reset your Taktils password');
  });

  it('escapes the name in html', () => {
    expect(authEmail('verify', 'id', 'https://x', '<b>Rina</b>').html).not.toContain('<b>Rina</b>');
  });
});
