// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import proxy, { config } from './proxy.ts';

const re = new RegExp(`^${config.matcher}$`);

describe('proxy matcher', () => {
  it.each(['/', '/en', '/id', '/en/library', '/about', '/akun'])('matches %s', (path) => {
    expect(re.test(path)).toBe(true);
  });

  it.each([
    '/_next/static/chunks/a.js',
    '/api/health',
    '/api/auth/session',
    '/favicon.ico',
    '/samples/armored-mewtwo.3mf',
  ])('skips %s', (path) => {
    expect(re.test(path)).toBe(false);
  });
});

const request = (path: string, cookie?: string) =>
  new NextRequest(new URL(path, 'http://localhost:3000'), cookie ? { headers: { cookie } } : undefined);
const SESSION = 'better-auth.session_token=abc.def';

describe('proxy auth redirect (optimistic)', () => {
  it.each([
    ['/id/akun', '/id/masuk?next=%2Fid%2Fakun'],
    ['/id/akun/keamanan', '/id/masuk?next=%2Fid%2Fakun%2Fkeamanan'],
    ['/account', '/sign-in?next=%2Faccount'],
    ['/id/admin', '/id/masuk?next=%2Fid%2Fadmin'],
    ['/admin?x=1', '/sign-in?next=%2Fadmin%3Fx%3D1'],
    ['/id/checkout', '/id/masuk?next=%2Fid%2Fcheckout'],
    ['/checkout', '/sign-in?next=%2Fcheckout'],
    ['/id/pesanan/PLX-1', '/id/masuk?next=%2Fid%2Fpesanan%2FPLX-1'],
    ['/orders/PLX-1', '/sign-in?next=%2Forders%2FPLX-1'],
  ])('sends %s without a session cookie to %s', async (path, target) => {
    const res = await proxy(request(path));
    expect(res.status).toBe(307);
    const location = new URL(res.headers.get('location') ?? '');
    expect(`${location.pathname}${location.search}`).toBe(target);
  });

  it('lets a request with a session cookie through (the page checks it for real)', async () => {
    const res = await proxy(request('/account', SESSION));
    expect(res.headers.get('location')).toBeNull();
  });

  it.each(['/', '/library', '/id/masuk', '/sign-in'])('does not guard public %s', async (path) => {
    const res = await proxy(request(path));
    expect(res.headers.get('location')?.includes('next=')).not.toBe(true);
  });

  it('still lets next-intl rewrite localized paths', async () => {
    const res = await proxy(request('/sign-in'));
    expect(res.headers.get('x-middleware-rewrite')).toContain('/en/masuk');
  });
});
