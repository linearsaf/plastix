// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();
vi.mock('@/lib/auth/server.ts', () => ({ getSession, getDb: () => ({}) }));
vi.mock('@/lib/server/queue.ts', () => ({ getSliceQueue: () => ({}), sliceJobResult: vi.fn() }));

const { GET, POST } = await import('./route.ts');

const params = { params: Promise.resolve({ jobId: '00000000-0000-7000-8000-000000000001' }) };
const post = () => new Request('http://localhost/api/admin/production/x/reslice', { method: 'POST' });

afterEach(() => getSession.mockReset());

describe('reslice route', () => {
  it.each(['customer', 'curator'])('gives a %s 403', async (role) => {
    getSession.mockResolvedValue({ user: { id: 'u1', role, isAnonymous: false } });
    expect((await POST(post(), params)).status).toBe(403);
    const poll = new Request(`http://localhost/x?sliceJobId=slice-${'a'.repeat(40)}`);
    expect((await GET(poll, params)).status).toBe(403);
  });

  it('gives a guest 401', async () => {
    getSession.mockResolvedValue(null);
    expect((await POST(post(), params)).status).toBe(401);
  });
});
