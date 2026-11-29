import { quoteExpiresAt } from '@plastix/core';
import { assessments, type Database, materials, modelFiles, sliceResults } from '@plastix/db';
import {
  enqueueSlice,
  progressOf,
  type SliceOutcome,
  type SliceProgress,
  type SliceQueue,
  type SliceQueueEvents,
  sliceJobData,
  sliceOutcome,
  sliceProgress,
} from '@plastix/queue';
import type { StorageDriver } from '@plastix/storage';
import { and, desc, eq, isNull, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { recordFunnelEvent } from './funnel.ts';
import { latestPricingConfig, MAX_QUANTITY, pickFilament, quotePrice } from './price.ts';
import type { RateLimiter } from './rate-limit.ts';
import { canAccessModel, type UploadSession } from './uploads.ts';

export const QUOTE_RATE = { perSession: 120, windowSeconds: 3600 } as const;
export const KEEPALIVE_MS = 15_000;
/** The only failure reason a customer sees; infrastructure errors stay in the worker log. */
const SLICING_FAILED = 'slicing_failed';

const STATUSES = ['PASS', 'WARN', 'MANUAL_REVIEW', 'REJECT'] as const;
type QuoteStatus = (typeof STATUSES)[number];

const check = z.object({
  code: z.string(),
  status: z.enum(STATUSES),
  message: z.string(),
  details: z.record(z.string(), z.unknown()),
});
const part = z.object({
  partIndex: z.number(),
  partName: z.string(),
  dimsMm: z.tuple([z.number(), z.number(), z.number()]),
  volumeCm3: z.number().nullable(),
  faceCount: z.number(),
  isRepaired: z.boolean(),
  status: z.enum(STATUSES),
});
/** `assessments.checks_json` as the worker writes it; unreadable parts degrade to empty lists. */
const checksJson = z.object({ checks: z.array(check).catch([]), parts: z.array(part).catch([]) });

export type QuoteCheck = z.output<typeof check>;
export type QuotePart = z.output<typeof part>;

export interface QuoteResult {
  status: QuoteStatus;
  checks: QuoteCheck[];
  parts: QuotePart[];
  modelFileId?: string;
  sliceResultId?: string;
  assessmentId?: string;
  /** From the real slice; null when the model was not sliced (REJECT, MANUAL_REVIEW, needs scale). */
  weightG: number | null;
  slotCount?: number;
  slotWeightsG?: number[];
  printTimeSeconds: number | null;
  /** Only for PASS/WARN with a slice result. */
  priceIdr?: number;
  /** The pricing revision in force is a draft: the UI labels the price "Harga sementara". */
  provisional: boolean;
  expiresAt: string;
  /** Why there is no price. */
  reason?: string;
}

export type QuoteState = 'queued' | 'active' | 'done' | 'failed';

export interface QuoteSnapshot {
  state: QuoteState;
  progress?: SliceProgress;
  result?: QuoteResult;
  reason?: string;
  /** What was sliced (GET only), so a reloaded page can restore the item's settings. */
  request?: QuoteRequestSettings;
}

/** The slice settings of a job, as the customer asked for them. */
export interface QuoteRequestSettings {
  materialCode: string;
  presetCode: string;
  scaleFactorBp: number;
  rotationDeg: [number, number, number] | null;
}

export interface QuoteDeps {
  db: Database;
  queue: SliceQueue;
  session: UploadSession | null;
}

export interface CreateQuoteDeps extends QuoteDeps {
  storage: StorageDriver;
  limiter: RateLimiter;
}

export interface QuoteStreamDeps extends QuoteDeps {
  events: SliceQueueEvents;
  keepaliveMs?: number;
}

type SliceJob = NonNullable<Awaited<ReturnType<SliceQueue['getJob']>>>;
interface Pricing {
  filamentId: string | undefined;
  filamentIds: string[];
  quantity: number;
}

const fail = (status: number, reason: string, headers?: HeadersInit) =>
  Response.json({ reason }, { status, ...(headers && { headers }) });

const quoteBody = sliceJobData.omit({ source: true });
const JOB_ID = /^slice-[0-9a-f]{40}$/;

/** `POST /api/quotes`: queues real slicing of an uploaded model (filament-agnostic) → `202 { jobId }`. */
export async function createQuote(deps: CreateQuoteDeps, input: unknown): Promise<Response> {
  const { session } = deps;
  if (!session) return fail(401, 'unauthenticated');
  const rate = await deps.limiter.hit(
    `rl:quote:user:${session.user.id}`,
    QUOTE_RATE.perSession,
    QUOTE_RATE.windowSeconds,
  );
  if (!rate.allowed) return fail(429, 'rate_limited', { 'Retry-After': String(rate.retryAfterSeconds) });

  const parsed = quoteBody.safeParse(input);
  if (!parsed.success) return fail(400, 'invalid_request');
  const [file] = await deps.db
    .select({ ownerId: modelFiles.ownerId, storageKey: modelFiles.storageKey })
    .from(modelFiles)
    .where(and(eq(modelFiles.id, parsed.data.modelFileId), isNull(modelFiles.deletedAt)))
    .limit(1);
  if (!file || !canAccessModel(session, file)) return fail(404, 'not_found');
  // complete() writes no flag: the object itself proves the upload finished.
  if (!(await deps.storage.headObject(file.storageKey)).exists) return fail(409, 'upload_incomplete');

  const jobId = await enqueueSlice(deps.queue, { ...parsed.data, source: 'upload' });
  await recordFunnelEvent(deps.db, 'quote_created', {
    sessionId: session.user.id,
    userId: session.user.id,
    refId: parsed.data.modelFileId,
  });
  return Response.json({ jobId }, { status: 202 });
}

/** The job, if the caller may see its model; unknown jobs and other people's jobs look the same. */
async function loadJob(deps: QuoteDeps, jobId: string): Promise<SliceJob | null> {
  if (!JOB_ID.test(jobId)) return null;
  const job = await deps.queue.getJob(jobId);
  const data = sliceJobData.safeParse(job?.data);
  if (!job || !data.success) return null;
  const [file] = await deps.db
    .select({ ownerId: modelFiles.ownerId })
    .from(modelFiles)
    .where(and(eq(modelFiles.id, data.data.modelFileId), isNull(modelFiles.deletedAt)))
    .limit(1);
  return file && canAccessModel(deps.session, file) ? job : null;
}

const pricingQuery = z.object({
  filamentId: z.uuid().optional(),
  filamentIds: z.string().optional(),
  quantity: z.coerce.number().int().min(1).max(MAX_QUANTITY).default(1),
});

const filamentIdList = z.array(z.uuid()).min(1).max(4);

/** `?filamentId=&filamentIds=&quantity=`; every filament must be active for the job's material. */
async function readPricing(db: Database, job: SliceJob, url: string): Promise<Pricing | null> {
  const params = new URL(url).searchParams;
  const query = pricingQuery.safeParse({
    filamentId: params.get('filamentId') ?? undefined,
    filamentIds: params.get('filamentIds') ?? undefined,
    quantity: params.get('quantity') ?? undefined,
  });
  if (!query.success) return null;
  const [material] = await db
    .select({ id: materials.id })
    .from(materials)
    .where(eq(materials.code, job.data.materialCode));
  if (!material) {
    if (query.data.filamentId || query.data.filamentIds !== undefined) return null;
    return { filamentId: undefined, filamentIds: [], quantity: query.data.quantity };
  }
  let filamentIds: string[] = [];
  if (query.data.filamentIds !== undefined) {
    const parsedIds = filamentIdList.safeParse(query.data.filamentIds.split(','));
    if (!parsedIds.success) return null;
    for (const id of new Set(parsedIds.data)) {
      if (!(await pickFilament(db, material.id, id))) return null;
    }
    filamentIds = parsedIds.data;
  }
  const primaryId = query.data.filamentId ?? filamentIds[0];
  const filament = await pickFilament(db, material.id, primaryId);
  if (primaryId && !filament) return null;
  const resolvedIds = filamentIds.length > 0 ? filamentIds : filament ? [filament.id] : [];
  return { filamentId: filament?.id, filamentIds: resolvedIds, quantity: query.data.quantity };
}

const DEFAULT_REASON: Record<QuoteStatus, string> = {
  PASS: 'Hasil slicing tidak tersedia.',
  WARN: 'Model perlu diskalakan atau diputar agar muat di printer.',
  MANUAL_REVIEW: 'Model perlu ditinjau tim kami sebelum diberi harga.',
  REJECT: 'Model tidak dapat dicetak.',
};

function reasonOf(outcome: SliceOutcome, checks: QuoteCheck[]): string {
  return (
    outcome.reason ??
    checks.find((c) => c.status === outcome.status)?.message ??
    checks.find((c) => c.status !== 'PASS')?.message ??
    DEFAULT_REASON[outcome.status]
  );
}

async function buildResult(
  db: Database,
  job: SliceJob,
  outcome: SliceOutcome,
  pricing: Pricing,
): Promise<QuoteResult> {
  const data = job.data;
  const config = await latestPricingConfig(db);
  const sliceId = outcome.sliceResultIds[0];
  const [slice] = sliceId
    ? await db
        .select({
          id: sliceResults.id,
          printerId: sliceResults.printerId,
          weightG: sliceResults.filamentWeightG,
          slotCount: sliceResults.slotCount,
          slotWeightsJson: sliceResults.slotWeightsJson,
          printTimeSeconds: sliceResults.printTimeSeconds,
        })
        .from(sliceResults)
        .where(eq(sliceResults.id, sliceId))
    : [];
  // Assessments carry no orientation or preset. A slice is saved in one transaction with its
  // assessment (same now()), so the newest assessment not after the slice is its own, even when a
  // later job (another rotation) assessed the same file. Compared in SQL: Date drops the microseconds.
  const [assessment] = await db
    .select({ id: assessments.id, status: assessments.status, checksJson: assessments.checksJson })
    .from(assessments)
    .where(
      and(
        eq(assessments.modelFileId, data.modelFileId),
        eq(assessments.nozzleDiameterMm, data.nozzleMm),
        eq(assessments.materialCode, data.materialCode),
        eq(assessments.scaleFactor, data.scaleFactorBp / 10_000),
        slice ? eq(assessments.printerId, slice.printerId) : undefined,
        slice
          ? lte(
              assessments.createdAt,
              sql`(select ${sliceResults.createdAt} from ${sliceResults} where ${sliceResults.id} = ${slice.id})`,
            )
          : undefined,
      ),
    )
    .orderBy(desc(assessments.createdAt), desc(assessments.id))
    .limit(1);
  const parsed = checksJson.safeParse(assessment?.checksJson);
  const checks = parsed.success ? parsed.data.checks : [];

  // A cache hit reports PASS and writes no assessment: the stored one has the real status (WARN).
  const status = outcome.cacheHit && slice && assessment ? assessment.status : outcome.status;
  const result: QuoteResult = {
    status,
    checks,
    parts: parsed.success ? parsed.data.parts : [],
    modelFileId: data.modelFileId,
    ...(slice ? { sliceResultId: slice.id } : {}),
    ...(assessment ? { assessmentId: assessment.id } : {}),
    weightG: slice?.weightG ?? null,
    ...(slice && slice.slotCount > 1 ? { slotCount: slice.slotCount } : {}),
    ...(slice && slice.slotCount > 1 && slice.slotWeightsJson.length === slice.slotCount
      ? { slotWeightsG: slice.slotWeightsJson }
      : {}),
    printTimeSeconds: slice?.printTimeSeconds ?? null,
    provisional: !config.isConfigured,
    expiresAt: quoteExpiresAt(new Date(job.finishedOn ?? Date.now()), config.quoteValidityDays).toISOString(),
  };
  const sliced = slice && (status === 'PASS' || status === 'WARN');
  if (!sliced) result.reason = reasonOf(outcome, checks);
  else if (pricing.filamentId) {
    const price = await quotePrice(db, {
      sliceResultId: slice.id,
      filamentId: pricing.filamentId,
      filamentIds: pricing.filamentIds,
      quantity: pricing.quantity,
      config,
    });
    result.priceIdr = price.priceIdr;
  }
  return result;
}

/** Current state of the job, read fresh from the queue; null when it is gone. */
async function snapshot(
  db: Database,
  queue: SliceQueue,
  jobId: string,
  pricing: Pricing,
): Promise<QuoteSnapshot | null> {
  let job = await queue.getJob(jobId);
  if (!job) return null;
  const state = await job.getState();
  if (state === 'completed') {
    // The job may have completed after it was read: read it again for returnvalue and finishedOn.
    if (job.finishedOn === undefined) job = await queue.getJob(jobId);
    const outcome = sliceOutcome.safeParse(job?.returnvalue);
    // Not readable as finished: it was replaced by a fresh run of the same work in between.
    if (!job || !outcome.success) return { state: 'queued', progress: progressOf('queued') };
    return { state: 'done', result: await buildResult(db, job, outcome.data, pricing) };
  }
  if (state === 'failed') return { state: 'failed', reason: SLICING_FAILED };
  if (state === 'unknown') return null;
  const progress = sliceProgress.safeParse(job.progress);
  return {
    state: state === 'active' ? 'active' : 'queued',
    progress: progress.success ? progress.data : progressOf('queued'),
  };
}

/** `GET /api/quotes/:jobId?filamentId=&quantity=`: state, progress, or the priced result. */
export async function getQuote(deps: QuoteDeps, jobId: string, url: string): Promise<Response> {
  const job = await loadJob(deps, jobId);
  if (!job) return fail(404, 'not_found');
  const pricing = await readPricing(deps.db, job, url);
  if (!pricing) return fail(400, 'invalid_request');
  const snap = await snapshot(deps.db, deps.queue, jobId, pricing);
  if (!snap) return fail(404, 'not_found');
  const { materialCode, presetCode, scaleFactorBp, rotationDeg } = job.data;
  const request: QuoteRequestSettings = { materialCode, presetCode, scaleFactorBp, rotationDeg };
  return Response.json({ ...snap, request }, { headers: { 'Cache-Control': 'private, no-store' } });
}

/**
 * `GET /api/quotes/:jobId/events` (SSE): `progress` while slicing, then one `done` (QuoteResult)
 * or `failed` ({ reason }) and the stream closes. A finished job answers at once.
 */
export async function streamQuote(deps: QuoteStreamDeps, jobId: string, request: Request): Promise<Response> {
  const job = await loadJob(deps, jobId);
  if (!job) return fail(404, 'not_found');
  const pricing = await readPricing(deps.db, job, request.url);
  if (!pricing) return fail(400, 'invalid_request');
  const { db, queue, events } = deps;

  const encoder = new TextEncoder();
  let closed = false;
  let cleanup = () => {};

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
          cleanup();
        }
      };
      const send = (event: string, data: unknown) =>
        write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      const close = () => {
        if (closed) return;
        closed = true;
        cleanup();
        controller.close();
      };
      // Progress only moves forward: an event that raced the first snapshot is not repeated.
      let lastPct = -1;
      const sendProgress = (progress: SliceProgress) => {
        if (progress.pct <= lastPct) return;
        lastPct = progress.pct;
        send('progress', progress);
      };
      /** Sends `done`/`failed` and closes if the job has finished; returns whether it did. */
      const finish = async (known?: QuoteSnapshot | null): Promise<boolean> => {
        try {
          const snap = known === undefined ? await snapshot(db, queue, jobId, pricing) : known;
          if (closed) return true;
          if (snap?.state === 'done') send('done', snap.result);
          else if (!snap || snap.state === 'failed') send('failed', { reason: SLICING_FAILED });
          else return false;
        } catch (err) {
          console.error('[quotes] reading job', jobId, err);
          send('failed', { reason: SLICING_FAILED });
        }
        close();
        return true;
      };

      const onProgress = ({ jobId: id, data }: { jobId: string; data: unknown }) => {
        if (id !== jobId) return;
        const progress = sliceProgress.safeParse(data);
        if (progress.success) sendProgress(progress.data);
      };
      // 'failed' may also be an attempt that will be retried: finish() checks the real state.
      const onFinished = ({ jobId: id }: { jobId: string }) => {
        if (id === jobId) void finish();
      };
      const onAbort = () => close();
      // The keepalive also re-checks the state, in case a finish event was missed.
      const keepalive = setInterval(() => {
        write(': keepalive\n\n');
        void finish();
      }, deps.keepaliveMs ?? KEEPALIVE_MS);
      cleanup = () => {
        clearInterval(keepalive);
        events.off('progress', onProgress);
        events.off('completed', onFinished);
        events.off('failed', onFinished);
        request.signal.removeEventListener('abort', onAbort);
      };

      events.on('progress', onProgress);
      events.on('completed', onFinished);
      events.on('failed', onFinished);
      request.signal.addEventListener('abort', onAbort);
      if (request.signal.aborted) return close();

      try {
        await events.waitUntilReady();
        const first = await snapshot(db, queue, jobId, pricing);
        if (!(await finish(first)) && first) sendProgress(first.progress ?? progressOf('queued'));
      } catch (err) {
        console.error('[quotes] starting stream', jobId, err);
        send('failed', { reason: SLICING_FAILED });
        close();
      }
    },
    cancel() {
      closed = true;
      cleanup();
    },
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
