import { Readable } from 'node:stream';
import { can } from '@plastix/auth/roles';
import { type Database, modelFiles } from '@plastix/db';
import {
  buildUploadKey,
  contentDisposition,
  type SignedFsTokenPayload,
  type StorageDriver,
  verifyFsToken,
  verifyUploadSize,
} from '@plastix/storage';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { recordFunnelEvent } from './funnel.ts';
import type { RateLimiter } from './rate-limit.ts';

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const UPLOAD_FORMATS = ['stl', '3mf', 'obj'] as const;
export type UploadFormat = (typeof UPLOAD_FORMATS)[number];
/** Unordered uploads are deleted after this (job in M9). */
export const UPLOAD_TTL_DAYS = 30;
export const UPLOAD_RATE = { anonymousPerIp: 20, perAccount: 60, windowSeconds: 3600 } as const;

const CONTENT_TYPES: Record<UploadFormat, string> = {
  stl: 'model/stl',
  '3mf': 'model/3mf',
  obj: 'model/obj',
};

/** The part of a Better Auth session these handlers use; anonymous users are real owners. */
export interface UploadSession {
  user: { id: string; role?: string | null | undefined; isAnonymous?: boolean | null | undefined };
}

export interface UploadDeps {
  db: Database;
  storage: StorageDriver;
  session: UploadSession | null;
}

export interface CreateUploadDeps extends UploadDeps {
  limiter: RateLimiter;
  clientIp: string;
}

export interface FsRouteDeps {
  storage: StorageDriver;
  hmacSecret: string;
}

/**
 * The owner, or a role that reviews uploads (owner, operator); curators never see customer files
 * (PRD §11). Callers answer 404 (never 403) otherwise, so ids do not leak.
 */
export function canAccessModel(session: UploadSession | null, file: { ownerId: string | null }): boolean {
  if (!session) return false;
  return (
    (file.ownerId !== null && file.ownerId === session.user.id) ||
    can(session.user.role, { review: ['read'] })
  );
}

const createBody = z.object({
  filename: z.string().trim().min(1).max(255),
  sizeBytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/i),
  format: z.string(),
  rightsConfirmed: z.literal(true),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fail = (status: number, reason: string, headers?: HeadersInit) =>
  Response.json({ reason }, { status, ...(headers && { headers }) });

const isFormat = (value: string): value is UploadFormat =>
  (UPLOAD_FORMATS as readonly string[]).includes(value);

/** `POST /api/uploads`: registers the file and hands out a signed PUT target. */
export async function createUpload(deps: CreateUploadDeps, input: unknown): Promise<Response> {
  const { session } = deps;
  if (!session) return fail(401, 'unauthenticated');

  const rate = session.user.isAnonymous
    ? await deps.limiter.hit(
        `rl:upload:ip:${deps.clientIp}`,
        UPLOAD_RATE.anonymousPerIp,
        UPLOAD_RATE.windowSeconds,
      )
    : await deps.limiter.hit(
        `rl:upload:user:${session.user.id}`,
        UPLOAD_RATE.perAccount,
        UPLOAD_RATE.windowSeconds,
      );
  if (!rate.allowed) return fail(429, 'rate_limited', { 'Retry-After': String(rate.retryAfterSeconds) });

  const parsed = createBody.safeParse(input);
  if (!parsed.success) {
    const rightsMissing = parsed.error.issues.some((issue) => issue.path[0] === 'rightsConfirmed');
    return fail(400, rightsMissing ? 'rights_not_confirmed' : 'invalid_request');
  }
  const { filename, sizeBytes } = parsed.data;
  const sha256 = parsed.data.sha256.toLowerCase();
  const format = parsed.data.format.toLowerCase();
  const extension = filename.toLowerCase().split('.').pop();
  if (!isFormat(format) || extension !== format) return fail(415, 'unsupported_format');
  if (sizeBytes > MAX_UPLOAD_BYTES) return fail(413, 'too_large');

  // The id is part of the storage key, so take it from Postgres (uuidv7) before inserting.
  const idResult = await deps.db.execute<{ id: string }>(sql`select uuidv7() as id`);
  const id = idResult.rows[0]?.id;
  if (!id) throw new Error('uuidv7() returned no id');
  const now = new Date();
  const storageKey = buildUploadKey(id, format, now);
  await deps.db.insert(modelFiles).values({
    id,
    ownerId: session.user.id,
    originalFilename: filename,
    sha256,
    format,
    sizeBytes,
    storageKey,
    sourceType: 'UPLOAD',
    expiresAt: new Date(now.getTime() + UPLOAD_TTL_DAYS * 24 * 3600 * 1000),
  });
  await recordFunnelEvent(deps.db, 'upload_created', {
    sessionId: session.user.id,
    userId: session.user.id,
    refId: id,
  });
  const upload = await deps.storage.getUploadTarget({
    key: storageKey,
    contentType: CONTENT_TYPES[format],
    maxBytes: sizeBytes,
  });
  return Response.json({ modelFileId: id, upload }, { status: 201 });
}

/** `POST /api/uploads/:id/complete`: the real stored size must match the declared one. */
export async function completeUpload(deps: UploadDeps, modelFileId: string): Promise<Response> {
  if (!UUID.test(modelFileId)) return fail(404, 'not_found');
  const [file] = await deps.db
    .select({
      ownerId: modelFiles.ownerId,
      storageKey: modelFiles.storageKey,
      sizeBytes: modelFiles.sizeBytes,
    })
    .from(modelFiles)
    .where(and(eq(modelFiles.id, modelFileId), isNull(modelFiles.deletedAt)))
    .limit(1);
  if (!file || !canAccessModel(deps.session, file)) return fail(404, 'not_found');

  const check = await verifyUploadSize(deps.storage, file.storageKey, MAX_UPLOAD_BYTES);
  if (!check.ok) return fail(422, check.reason);
  if (check.sizeBytes !== file.sizeBytes) {
    await deps.storage.deleteObject(file.storageKey);
    return fail(422, 'size_mismatch');
  }
  return Response.json({ ok: true });
}

function readToken(
  request: Request,
  op: SignedFsTokenPayload['op'],
  secret: string,
): SignedFsTokenPayload | null {
  try {
    const payload = verifyFsToken(new URL(request.url).searchParams.get('token') ?? '', secret);
    return payload.op === op ? payload : null;
  } catch {
    return null;
  }
}

class BodyTooLarge extends Error {}

/** Yields the body chunks and throws once more than `maxBytes` have arrived. */
async function* capped(body: ReadableStream<Uint8Array>, maxBytes: number) {
  const reader = body.getReader();
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      received += value.byteLength;
      if (received > maxBytes) throw new BodyTooLarge();
      yield value;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

/** `PUT /api/storage/upload?token=` for the `fs` driver; the size cap is enforced while streaming. */
export async function receiveFsUpload(request: Request, deps: FsRouteDeps): Promise<Response> {
  const token = readToken(request, 'put', deps.hmacSecret);
  if (!token || typeof token.maxBytes !== 'number' || !token.contentType) return fail(403, 'forbidden');
  if (request.headers.get('content-type') !== token.contentType) return fail(415, 'content_type_mismatch');
  if (Number(request.headers.get('content-length') ?? 0) > token.maxBytes) return fail(413, 'too_large');
  if (!request.body) return fail(400, 'empty');

  try {
    await deps.storage.putObject({
      key: token.key,
      body: Readable.from(capped(request.body, token.maxBytes)),
      contentType: token.contentType,
    });
  } catch (err) {
    // The driver drops its temp file; an earlier complete upload under this key stays.
    if (!(err instanceof BodyTooLarge)) throw err;
    return fail(413, 'too_large');
  }
  return new Response(null, { status: 200 });
}

/** `GET /api/storage/download?token=` for the `fs` driver. */
export async function serveFsDownload(request: Request, deps: FsRouteDeps): Promise<Response> {
  const token = readToken(request, 'get', deps.hmacSecret);
  if (!token) return fail(403, 'forbidden');
  const head = await deps.storage.headObject(token.key);
  if (!head.exists) return fail(404, 'not_found');
  const stream = await deps.storage.getObjectStream(token.key);
  const headers = new Headers({
    'Content-Type': 'application/octet-stream',
    'Content-Length': String(head.sizeBytes),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  if (token.downloadFilename) headers.set('Content-Disposition', contentDisposition(token.downloadFilename));
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { headers });
}
