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
    '/samples/stand-hp-meja.stl',
  ])('skips %s', (path) => {
    expect(re.test(path)).toBe(false);
  });
});

const request = (path: string, cookie?: string) =>
  new NextRequest(new URL(path, 'http://localhost:3000'), cookie ? { headers: { cookie } } : undefined);
const SESSION = 'better-auth.session_token=abc.def';

describe('proxy auth redirect (optimistic)', () => {
  it.each([
    ['/akun', '/masuk?next=%2Fakun'],
    ['/akun/keamanan', '/masuk?next=%2Fakun%2Fkeamanan'],
    ['/en/account', '/en/sign-in?next=%2Fen%2Faccount'],
    ['/admin', '/masuk?next=%2Fadmin'],
    ['/en/admin?x=1', '/en/sign-in?next=%2Fen%2Fadmin%3Fx%3D1'],
    ['/checkout', '/masuk?next=%2Fcheckout'],
    ['/en/checkout', '/en/sign-in?next=%2Fen%2Fcheckout'],
    ['/pesanan/PLX-1', '/masuk?next=%2Fpesanan%2FPLX-1'],
    ['/en/orders/PLX-1', '/en/sign-in?next=%2Fen%2Forders%2FPLX-1'],
  ])('sends %s without a session cookie to %s', async (path, target) => {
    const res = await proxy(request(path));
    expect(res.status).toBe(307);
    const location = new URL(res.headers.get('location') ?? '');
    expect(`${location.pathname}${location.search}`).toBe(target);
  });

  it('lets a request with a session cookie through (the page checks it for real)', async () => {
    const res = await proxy(request('/akun', SESSION));
    expect(res.headers.get('location')).toBeNull();
  });

  it.each(['/', '/library', '/masuk', '/en/sign-in'])('does not guard public %s', async (path) => {
    const res = await proxy(request(path));
    expect(res.headers.get('location')?.includes('next=')).not.toBe(true);
  });

  it('still lets next-intl rewrite localized paths', async () => {
    const res = await proxy(request('/en/sign-in'));
    expect(res.headers.get('x-middleware-rewrite')).toContain('/en/masuk');
  });
});
