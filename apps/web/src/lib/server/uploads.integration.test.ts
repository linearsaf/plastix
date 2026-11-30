// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { funnelEvents, modelFiles, user } from '@taktils/db';
import { dockerAvailable, startMigratedDb } from '@taktils/db/testing';
import { FsStorageDriver, signFsToken, type UploadTarget } from '@taktils/storage';
import { eq } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createValkeyRateLimiter, type RateLimiter } from './rate-limit.ts';
import {
  canAccessModel,
  completeUpload,
  createUpload,
  MAX_UPLOAD_BYTES,
  receiveFsUpload,
  serveFsDownload,
  type UploadSession,
} from './uploads.ts';

const SECRET = 'b7e2c94f1a3d58e60c2f9b7a14d3e8c5b7e2c94f1a3d58e6';
const BASE = 'http://localhost:3000';
const SHA = 'a'.repeat(64);

describe.skipIf(!dockerAvailable)('uploads', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let valkey: StartedTestContainer;
  let redis: Redis;
  let limiter: RateLimiter;
  let root: string;
  let storage: FsStorageDriver;
  let seq = 0;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    valkey = await new GenericContainer('valkey/valkey:9-alpine').withExposedPorts(6379).start();
    redis = new Redis(`redis://${valkey.getHost()}:${valkey.getMappedPort(6379)}`);
    limiter = createValkeyRateLimiter(redis);
    root = await mkdtemp(join(tmpdir(), 'taktils-uploads-'));
    storage = new FsStorageDriver({ rootDir: root, baseUrl: BASE, hmacSecret: SECRET });
  }, 180_000);
  afterAll(async () => {
    await redis?.quit();
    await ctx?.stop();
    await valkey?.stop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  async function newUser(opts: { anonymous?: boolean; role?: string } = {}): Promise<UploadSession> {
    seq += 1;
    const id = `user-${seq}`;
    await ctx.db.insert(user).values({
      id,
      name: id,
      email: `${id}@example.test`,
      isAnonymous: opts.anonymous ?? false,
      role: opts.role ?? 'customer',
    });
    return { user: { id, role: opts.role ?? 'customer', isAnonymous: opts.anonymous ?? false } };
  }

  const deps = (session: UploadSession | null, clientIp = `10.0.0.${seq}`) => ({
    db: ctx.db,
    storage,
    limiter,
    session,
    clientIp,
  });

  const body = (overrides: Record<string, unknown> = {}) => ({
    filename: 'bracket.stl',
    sizeBytes: 5,
    sha256: SHA,
    format: 'stl',
    rightsConfirmed: true,
    ...overrides,
  });

  async function put(target: UploadTarget, data: Uint8Array<ArrayBuffer> | string, contentType?: string) {
    return receiveFsUpload(
      new Request(target.url, {
        method: 'PUT',
        headers: { 'Content-Type': contentType ?? target.headers['Content-Type'] ?? '' },
        body: data,
      }),
      { storage, hmacSecret: SECRET },
    );
  }

  async function created(session: UploadSession, overrides: Record<string, unknown> = {}) {
    const res = await createUpload(deps(session), body(overrides));
    expect(res.status).toBe(201);
    return (await res.json()) as { modelFileId: string; upload: UploadTarget };
  }

  it('lets an anonymous owner create, upload and complete a file', async () => {
    const session = await newUser({ anonymous: true });
    const before = Date.now();
    const { modelFileId, upload } = await created(session);

    const [row] = await ctx.db.select().from(modelFiles).where(eq(modelFiles.id, modelFileId));
    expect(row).toMatchObject({
      ownerId: session.user.id,
      originalFilename: 'bracket.stl',
      sha256: SHA,
      format: 'stl',
      sizeBytes: 5,
      storageKey: upload.storageKey,
      sourceType: 'UPLOAD',
    });
    expect(upload.storageKey).toMatch(new RegExp(`^uploads/\\d{4}/\\d{2}/${modelFileId}\\.stl$`));
    const thirtyDays = 30 * 24 * 3600 * 1000;
    expect(row?.expiresAt?.getTime()).toBeGreaterThanOrEqual(before + thirtyDays - 1000);
    expect(row?.expiresAt?.getTime()).toBeLessThanOrEqual(Date.now() + thirtyDays + 1000);
    const events = await ctx.db.select().from(funnelEvents).where(eq(funnelEvents.refId, modelFileId));
    expect(events.map((e) => [e.event, e.sessionId])).toEqual([['upload_created', session.user.id]]);

    expect((await put(upload, 'solid')).status).toBe(200);
    const done = await completeUpload(deps(session), modelFileId);
    expect(done.status).toBe(200);
    expect(await done.json()).toEqual({ ok: true });

    const url = await storage.getDownloadUrl({ key: upload.storageKey, downloadFilename: 'bracket.stl' });
    const download = await serveFsDownload(new Request(url), { storage, hmacSecret: SECRET });
    expect(download.status).toBe(200);
    expect(download.headers.get('content-disposition')).toContain('bracket.stl');
    expect(await download.text()).toBe('solid');
  });

  it('answers 404 to another user completing the upload, but lets staff through', async () => {
    const owner = await newUser({ anonymous: true });
    const { modelFileId, upload } = await created(owner);
    await put(upload, 'solid');

    const stranger = await newUser();
    expect((await completeUpload(deps(stranger), modelFileId)).status).toBe(404);
    expect((await completeUpload(deps(null), modelFileId)).status).toBe(404);
    expect((await completeUpload(deps(owner), 'not-a-uuid')).status).toBe(404);

    const operator = await newUser({ role: 'operator' });
    expect((await completeUpload(deps(operator), modelFileId)).status).toBe(200);
  });

  it('rejects a completed upload whose size differs from the declared one and deletes it', async () => {
    const session = await newUser();
    const { modelFileId, upload } = await created(session, { sizeBytes: 10 });
    expect((await put(upload, 'short')).status).toBe(200);

    const res = await completeUpload(deps(session), modelFileId);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ reason: 'size_mismatch' });
    expect(await storage.headObject(upload.storageKey)).toEqual({ exists: false });
  });

  it('reports a missing object on complete', async () => {
    const session = await newUser();
    const { modelFileId } = await created(session);
    const res = await completeUpload(deps(session), modelFileId);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ reason: 'missing' });
  });

  it('validates the request', async () => {
    const session = await newUser();
    expect((await createUpload(deps(null), body())).status).toBe(401);
    expect((await createUpload(deps(session), body({ sizeBytes: MAX_UPLOAD_BYTES + 1 }))).status).toBe(413);
    expect((await createUpload(deps(session), body({ rightsConfirmed: false }))).status).toBe(400);
    expect((await createUpload(deps(session), body({ rightsConfirmed: undefined }))).status).toBe(400);
    expect((await createUpload(deps(session), body({ format: 'step', filename: 'a.step' }))).status).toBe(
      415,
    );
    expect((await createUpload(deps(session), body({ filename: 'a.obj' }))).status).toBe(415);
    expect((await createUpload(deps(session), body({ sha256: 'nope' }))).status).toBe(400);
    expect((await createUpload(deps(session), 'garbage')).status).toBe(400);
    expect((await createUpload(deps(session), body({ filename: 'A.STL' }))).status).toBe(201);
  });

  it('allows 20 uploads per hour from one anonymous IP and refuses the 21st', async () => {
    const ip = '203.0.113.7';
    for (let i = 0; i < 20; i += 1) {
      const anon = await newUser({ anonymous: true });
      expect((await createUpload(deps(anon, ip), body())).status).toBe(201);
    }
    const anon = await newUser({ anonymous: true });
    const res = await createUpload(deps(anon, ip), body());
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    // A signed-in account is limited per account, not per IP.
    expect((await createUpload(deps(await newUser(), ip), body())).status).toBe(201);
  });

  it('allows 60 uploads per hour per account', async () => {
    const session = await newUser();
    for (let i = 0; i < 60; i += 1) {
      expect((await createUpload(deps(session, `198.51.100.${i}`), body())).status).toBe(201);
    }
    expect((await createUpload(deps(session, '198.51.100.250'), body())).status).toBe(429);
  });

  it('cuts off a PUT that exceeds maxBytes and leaves no file', async () => {
    const session = await newUser();
    const { upload } = await created(session, { sizeBytes: 4 });
    const res = await put(upload, new Uint8Array(64 * 1024));
    expect(res.status).toBe(413);
    expect(await storage.headObject(upload.storageKey)).toEqual({ exists: false });
    expect(await storage.listKeys('uploads')).not.toContain(upload.storageKey);
  });

  it('keeps an earlier good upload when a later PUT with the same token is too large', async () => {
    const session = await newUser();
    const { upload } = await created(session, { sizeBytes: 4 });
    expect((await put(upload, 'soli')).status).toBe(200);
    expect((await put(upload, new Uint8Array(64 * 1024))).status).toBe(413);
    expect(await storage.headObject(upload.storageKey)).toEqual({ exists: true, sizeBytes: 4 });
  });

  it('accepts an uppercase sha256 and stores it lowercase', async () => {
    const session = await newUser();
    const { modelFileId } = await created(session, { sha256: 'AB'.repeat(32) });
    const [row] = await ctx.db.select().from(modelFiles).where(eq(modelFiles.id, modelFileId));
    expect(row?.sha256).toBe('ab'.repeat(32));
  });

  it('refuses a PUT with a different Content-Type', async () => {
    const session = await newUser();
    const { upload } = await created(session);
    expect((await put(upload, 'solid', 'text/plain')).status).toBe(415);
    expect(await storage.headObject(upload.storageKey)).toEqual({ exists: false });
  });

  it('refuses expired, forged and wrong-operation tokens with 403', async () => {
    const key = 'uploads/2026/11/expired.stl';
    const expired = signFsToken(
      { op: 'put', key, exp: Math.floor(Date.now() / 1000) - 10, maxBytes: 10, contentType: 'model/stl' },
      SECRET,
    );
    const putReq = (token: string) =>
      new Request(`${BASE}/api/storage/upload?token=${encodeURIComponent(token)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'model/stl' },
        body: 'solid',
      });
    expect((await receiveFsUpload(putReq(expired), { storage, hmacSecret: SECRET })).status).toBe(403);
    expect((await receiveFsUpload(putReq(`${expired}x`), { storage, hmacSecret: SECRET })).status).toBe(403);

    const getToken = signFsToken({ op: 'get', key, exp: Math.floor(Date.now() / 1000) + 60 }, SECRET);
    expect((await receiveFsUpload(putReq(getToken), { storage, hmacSecret: SECRET })).status).toBe(403);

    const expiredGet = signFsToken({ op: 'get', key, exp: Math.floor(Date.now() / 1000) - 10 }, SECRET);
    const download = (token: string) =>
      serveFsDownload(new Request(`${BASE}/api/storage/download?token=${encodeURIComponent(token)}`), {
        storage,
        hmacSecret: SECRET,
      });
    expect((await download(expiredGet)).status).toBe(403);
    expect((await download('')).status).toBe(403);
    expect((await download(getToken)).status).toBe(404);
  });
});

describe('canAccessModel', () => {
  const file = { ownerId: 'u1' };
  it('allows the owner and the roles that review uploads (owner, operator), not the curator', () => {
    expect(canAccessModel({ user: { id: 'u1', role: 'customer' } }, file)).toBe(true);
    expect(canAccessModel({ user: { id: 'u2', role: 'customer' } }, file)).toBe(false);
    expect(canAccessModel({ user: { id: 'u2', role: 'curator' } }, file)).toBe(false);
    expect(canAccessModel({ user: { id: 'u2', role: 'operator' } }, file)).toBe(true);
    expect(canAccessModel({ user: { id: 'u2', role: 'owner' } }, file)).toBe(true);
    expect(canAccessModel(null, file)).toBe(false);
    expect(canAccessModel({ user: { id: 'u2', role: 'customer' } }, { ownerId: null })).toBe(false);
  });
});
