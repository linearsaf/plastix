// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();
const appendCatalogRender = vi.fn();
vi.mock('@/lib/auth/server.ts', () => ({ getSession, getDb: () => ({}) }));
const MEILI = { meili: true };
vi.mock('@/lib/server/storage.ts', () => ({ getStorage: () => ({ driver: {} }) }));
vi.mock('@/lib/server/search.ts', () => ({ getMeiliClient: () => MEILI }));
vi.mock('@/lib/server/admin-catalog.ts', () => ({
  AdminCatalogNotFoundError: class extends Error {},
  appendCatalogRender,
}));

const { POST } = await import('./route.ts');

const ID = '00000000-0000-7000-8000-000000000001';
const params = { params: Promise.resolve({ id: ID }) };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const post = (body: Uint8Array, type = 'image/png') =>
  new Request(`http://localhost/api/admin/catalog/${ID}/renders`, {
    method: 'POST',
    headers: { 'Content-Type': type },
    body: body as BodyInit,
  });
const asRole = (role: string) =>
  getSession.mockResolvedValue({ user: { id: 'u1', role, isAnonymous: false } });

afterEach(() => {
  getSession.mockReset();
  appendCatalogRender.mockReset();
});

describe('catalog renders route', () => {
  it('gives a guest 401', async () => {
    getSession.mockResolvedValue(null);
    expect((await POST(post(PNG), params)).status).toBe(401);
  });

  it.each(['customer', 'operator'])('gives a %s 403', async (role) => {
    asRole(role);
    expect((await POST(post(PNG), params)).status).toBe(403);
    expect(appendCatalogRender).not.toHaveBeenCalled();
  });

  it('rejects a body that is not a PNG even with an image/png content type', async () => {
    asRole('curator');
    const res = await POST(post(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0])), params);
    expect(res.status).toBe(400);
    expect(appendCatalogRender).not.toHaveBeenCalled();
  });

  it('rejects a PNG over 4 MB', async () => {
    asRole('curator');
    const big = new Uint8Array(4 * 1024 * 1024 + 1);
    big.set(PNG);
    expect((await POST(post(big), params)).status).toBe(400);
    expect(appendCatalogRender).not.toHaveBeenCalled();
  });

  it('stores a valid PNG for a curator', async () => {
    asRole('curator');
    appendCatalogRender.mockResolvedValue({ key: `catalog/renders/${ID}/1.png` });
    const res = await POST(post(PNG), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ key: `catalog/renders/${ID}/1.png` });
    expect(appendCatalogRender).toHaveBeenCalledOnce();
    // The search client goes along so library cards pick up the new lead image.
    expect(appendCatalogRender.mock.calls[0]?.[2]).toBe(MEILI);
  });
});
