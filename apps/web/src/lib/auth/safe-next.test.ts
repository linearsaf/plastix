import { describe, expect, it } from 'vitest';
import { safeNext } from './safe-next.ts';

describe('safeNext', () => {
  it('keeps internal paths with their query', () => {
    expect(safeNext('/akun')).toBe('/akun');
    expect(safeNext('/en/account?tab=security')).toBe('/en/account?tab=security');
  });

  it.each([
    'https://evil.com',
    '//evil.com',
    '/\\evil.com',
    '\\\\evil.com',
    'javascript:alert(1)',
    '/%2F%2Fevil.com',
    '',
    null,
    'akun',
    '/api/auth/sign-out',
  ])('falls back to home for %s', (raw) => {
    expect(safeNext(raw)).toBe('/');
  });

  it('uses the given fallback', () => {
    expect(safeNext(null, '/en')).toBe('/en');
  });
});
