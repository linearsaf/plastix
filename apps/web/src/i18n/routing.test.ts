import { describe, expect, it } from 'vitest';
import { routing } from './routing.ts';

describe('routing', () => {
  it('defines id and en with id as default', () => {
    expect(routing.locales).toEqual(['id', 'en']);
    expect(routing.defaultLocale).toBe('id');
  });

  it('omits the prefix for the default locale', () => {
    expect(routing.localePrefix).toBe('as-needed');
  });

  it('never detects the locale: / always serves Indonesian', () => {
    expect(routing.localeDetection).toBe(false);
  });

  it('keeps Indonesian paths as the internal names and translates them for English', () => {
    const p = routing.pathnames as Record<string, string | Record<string, string>>;
    expect(p['/masuk']).toEqual({ id: '/masuk', en: '/sign-in' });
    expect(p['/akun']).toEqual({ id: '/akun', en: '/account' });
    expect(p['/library']).toBe('/library');
    for (const internal of [
      '/',
      '/library/[slug]',
      '/unggah',
      '/lacak',
      '/keranjang',
      '/checkout',
      '/pesanan/[orderNumber]',
      '/kebijakan',
      '/cara-kerja',
      '/daftar',
      '/lupa-sandi',
      '/atur-ulang-sandi',
      '/verifikasi-email',
      '/admin',
      '/admin/catalog',
    ]) {
      expect(p[internal]).toBeDefined();
    }
  });
});
