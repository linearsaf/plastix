// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { computeLinePrice } from '@taktils/core';
import {
  assessments,
  filaments,
  funnelEvents,
  materials,
  modelFiles,
  pricingConfigs,
  printerNozzles,
  printers,
  qualityPresets,
  seed,
  sliceResults,
  user,
} from '@taktils/db';
import { dockerAvailable, startMigratedDb } from '@taktils/db/testing';
import {
  connectionFromUrl,
  createSliceQueue,
  createSliceQueueEvents,
  normalizeRotation,
  progressOf,
  QUEUE_SLICE,
  type SliceJobData,
  type SliceOutcome,
  type SliceQueue,
  type SliceQueueEvents,
} from '@taktils/queue';
import { FsStorageDriver } from '@taktils/storage';
import { type Job, Worker } from 'bullmq';
import { and, desc, eq } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PriceInputError, quotePrice } from './price.ts';
import {
  createQuote,
  getQuote,
  QUOTE_RATE,
  type QuoteResult,
  type QuoteSnapshot,
  streamQuote,
} from './quotes.ts';
import { createValkeyRateLimiter, type RateLimiter } from './rate-limit.ts';
import type { UploadSession } from './uploads.ts';

const SECRET = 'b7e2c94f1a3d58e60c2f9b7a14d3e8c5b7e2c94f1a3d58e6';
const BASE = 'http://localhost:3000';
const PREFIX = 'quotes';

type Behaviour = 'pass' | 'warn' | 'unfit' | 'reject' | 'manual' | 'crash' | 'multicolor';

interface SseEvent {
  event: string;
  data: unknown;
}

/** Reads `event:`/`data:` frames (and `:` comments as `comment`) from an SSE response body. */
function sseReader(res: Response) {
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  return {
    async next(timeoutMs = 10_000): Promise<SseEvent | 'closed'> {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const end = buffer.indexOf('\n\n');
        if (end >= 0) {
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (frame.startsWith(':')) return { event: 'comment', data: frame.slice(1).trim() };
          const event = /^event: (.*)$/m.exec(frame)?.[1] ?? 'message';
          const data = /^data: (.*)$/m.exec(frame)?.[1];
          return { event, data: data === undefined ? undefined : JSON.parse(data) };
        }
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error('SSE: no event before timeout');
        let timer: NodeJS.Timeout | undefined;
        const chunk = await Promise.race([
          reader.read(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('SSE: no event before timeout')), remaining);
          }),
        ]).finally(() => clearTimeout(timer));
        if (chunk.done) return 'closed';
        buffer += decoder.decode(chunk.value, { stream: true });
      }
    },
    cancel: () => reader.cancel(),
  };
}

describe.skipIf(!dockerAvailable)('quotes', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let valkey: StartedTestContainer;
  let valkeyUrl: string;
  let redis: Redis;
  let limiter: RateLimiter;
  let queue: SliceQueue;
  let events: SliceQueueEvents;
  let root: string;
  let storage: FsStorageDriver;
  let combo: { printerId: string; nozzleId: string; presetId: string; materialId: string; tcf: number };
  const behaviours = new Map<string, Behaviour>();
  let seq = 0;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    await seed(ctx.db);
    valkey = await new GenericContainer('valkey/valkey:9-alpine').withExposedPorts(6379).start();
    valkeyUrl = `redis://${valkey.getHost()}:${valkey.getMappedPort(6379)}`;
    redis = new Redis(valkeyUrl);
    limiter = createValkeyRateLimiter(redis);
    queue = createSliceQueue(valkeyUrl, { prefix: PREFIX, backoffDelayMs: 10 });
    events = createSliceQueueEvents(valkeyUrl, { prefix: PREFIX });
    await events.waitUntilReady();
    root = await mkdtemp(join(tmpdir(), 'taktils-quotes-'));
    storage = new FsStorageDriver({ rootDir: root, baseUrl: BASE, hmacSecret: SECRET });

    const [printer] = await ctx.db.select().from(printers).limit(1);
    const [nozzle] = await ctx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [preset] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    if (!printer || !nozzle || !preset || !pla) throw new Error('seed incomplete');
    combo = {
      printerId: printer.id,
      nozzleId: nozzle.id,
      presetId: preset.id,
      materialId: pla.id,
      tcf: printer.timeCorrectionFactor,
    };
    // One PLA colour is cheaper, so "no colour picked yet" has a single right answer.
    await ctx.db.update(filaments).set({ pricePerKgIdr: 200_000 }).where(eq(filaments.slug, 'pla-biru'));
  }, 180_000);
  afterAll(async () => {
    await events?.close();
    await queue?.close();
    await redis?.quit();
    await ctx?.stop();
    await valkey?.stop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  /**
   * Stands in for apps/worker like processSlice: a cached slice returns PASS without a new
   * assessment; otherwise the assessment and the slice are saved in one transaction.
   */
  async function fakeSlice(job: Job<SliceJobData, SliceOutcome>): Promise<SliceOutcome> {
    const data = job.data;
    const orientationHash = normalizeRotation(data.rotationDeg);
    const behaviour =
      behaviours.get(`${data.modelFileId}:${orientationHash}`) ?? behaviours.get(data.modelFileId) ?? 'pass';
    if (behaviour === 'crash') throw new Error('sandbox unreachable at /internal/socket');
    const key = {
      modelFileId: data.modelFileId,
      printerId: combo.printerId,
      nozzleId: combo.nozzleId,
      presetId: combo.presetId,
      materialId: combo.materialId,
      scaleFactorBp: data.scaleFactorBp,
      orientationHash,
      profileVersion: 'test',
    };
    const [cached] = await ctx.db
      .select({ id: sliceResults.id })
      .from(sliceResults)
      .where(
        and(
          eq(sliceResults.modelFileId, key.modelFileId),
          eq(sliceResults.scaleFactorBp, key.scaleFactorBp),
          eq(sliceResults.orientationHash, key.orientationHash),
        ),
      );
    if (cached) {
      await job.updateProgress(progressOf('done'));
      return { status: 'PASS', sliceResultIds: [cached.id], cacheHit: true };
    }
    await job.updateProgress(progressOf('download'));
    await job.updateProgress(progressOf('analyze'));
    const assessment = {
      modelFileId: data.modelFileId,
      printerId: combo.printerId,
      nozzleDiameterMm: data.nozzleMm,
      materialCode: data.materialCode,
      scaleFactor: data.scaleFactorBp / 10_000,
    };
    const parts = [
      {
        partIndex: 0,
        partName: 'part_000',
        dimsMm: [20, 20, 20],
        volumeCm3: 8,
        faceCount: 12,
        isRepaired: false,
        status: 'PASS',
      },
    ];
    const unsliced = { reject: 'REJECT', manual: 'MANUAL_REVIEW', unfit: 'WARN' } as const;
    if (behaviour === 'reject' || behaviour === 'manual' || behaviour === 'unfit') {
      const status = unsliced[behaviour];
      const message = {
        reject: 'Model melebihi area cetak.',
        manual: 'Mesh perlu diperiksa manual.',
        unfit: 'Model tidak muat; putar atau skalakan.',
      }[behaviour];
      await ctx.db.insert(assessments).values({
        ...assessment,
        status,
        checksJson: {
          checks: [
            { code: 'file_valid', status: 'PASS', message: 'ok', details: {} },
            { code: 'geometry', status, message, details: {} },
          ],
          parts,
          slices: [],
        },
      });
      await job.updateProgress(progressOf('done'));
      return { status, sliceResultIds: [], cacheHit: false };
    }
    const status = behaviour === 'warn' ? 'WARN' : 'PASS';
    const checks =
      behaviour === 'warn'
        ? [{ code: 'thin_walls', status: 'WARN', message: 'Dinding tipis.', details: {} }]
        : [{ code: 'file_valid', status: 'PASS', message: 'ok', details: {} }];
    await job.updateProgress(progressOf('upload'));
    const id = await ctx.db.transaction(async (tx) => {
      await tx
        .insert(assessments)
        .values({ ...assessment, status, checksJson: { checks, parts, slices: [] } });
      const [row] = await tx
        .insert(sliceResults)
        .values({
          ...key,
          slotCount: behaviour === 'multicolor' ? 2 : 1,
          slotWeightsJson: behaviour === 'multicolor' ? [30, 20] : [],
          filamentWeightG: 50,
          printTimeSeconds: 3600,
          partsJson: [
            { partIndex: 0, weightG: 50, printTimeSeconds: 3600, layerCount: 100, outputStorageKey: 'k' },
          ],
        })
        .returning({ id: sliceResults.id });
      return row?.id ?? '';
    });
    await job.updateProgress(progressOf('done'));
    return { status, sliceResultIds: [id], cacheHit: false };
  }

  function startWorker() {
    return new Worker<SliceJobData, SliceOutcome>(QUEUE_SLICE, fakeSlice, {
      connection: connectionFromUrl(valkeyUrl),
      prefix: PREFIX,
      concurrency: 1,
    });
  }

  async function settle(jobId: string, timeoutMs = 15_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const state = await (await queue.getJob(jobId))?.getState();
      if (state === 'completed' || state === 'failed') return;
      if (Date.now() > deadline) throw new Error(`job ${jobId} still ${state}`);
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  async function newUser(role = 'customer'): Promise<UploadSession> {
    seq += 1;
    const id = `quote-user-${seq}`;
    await ctx.db.insert(user).values({ id, name: id, email: `${id}@example.test`, role });
    return { user: { id, role } };
  }

  async function newModel(owner: UploadSession, opts: { stored?: boolean; behaviour?: Behaviour } = {}) {
    seq += 1;
    const storageKey = `uploads/2026/11/quote-${seq}.stl`;
    const [row] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: owner.user.id,
        originalFilename: 'bracket.stl',
        sha256: 'a'.repeat(64),
        format: 'stl',
        sizeBytes: 5,
        storageKey,
      })
      .returning({ id: modelFiles.id });
    if (!row) throw new Error('model insert failed');
    if (opts.stored ?? true) await storage.putObject({ key: storageKey, body: Buffer.from('solid') });
    behaviours.set(row.id, opts.behaviour ?? 'pass');
    return row.id;
  }

  const body = (modelFileId: string, overrides: Record<string, unknown> = {}) => ({
    modelFileId,
    materialCode: 'PLA',
    presetCode: 'standar',
    nozzleMm: 0.4,
    scaleFactorBp: 10_000,
    rotationDeg: null,
    ...overrides,
  });

  const post = (session: UploadSession | null, input: unknown) =>
    createQuote({ db: ctx.db, storage, queue, limiter, session }, input);

  async function enqueue(session: UploadSession, modelFileId: string, overrides = {}) {
    const res = await post(session, body(modelFileId, overrides));
    expect(res.status).toBe(202);
    return ((await res.json()) as { jobId: string }).jobId;
  }

  const get = async (session: UploadSession | null, jobId: string, query = '') => {
    const res = await getQuote({ db: ctx.db, queue, session }, jobId, `${BASE}/api/quotes/${jobId}${query}`);
    return { status: res.status, json: (await res.json()) as QuoteSnapshot & { reason?: string } };
  };

  const stream = (session: UploadSession | null, jobId: string, query = '', signal?: AbortSignal) =>
    streamQuote(
      { db: ctx.db, queue, events, session, keepaliveMs: 15_000 },
      jobId,
      new Request(`${BASE}/api/quotes/${jobId}/events${query}`, signal ? { signal } : {}),
    );

  async function filament(slug: string) {
    const [row] = await ctx.db.select().from(filaments).where(eq(filaments.slug, slug));
    if (!row) throw new Error(`filament ${slug} missing`);
    return row;
  }

  async function latestConfig() {
    const [config] = await ctx.db
      .select()
      .from(pricingConfigs)
      .orderBy(desc(pricingConfigs.effectiveFrom))
      .limit(1);
    if (!config) throw new Error('no pricing config');
    return config;
  }

  async function expectedPrice(pricePerKg: number, quantity: number) {
    const config = await latestConfig();
    return computeLinePrice(
      { weightGrams: 50, printSeconds: 3600, quantity },
      {
        materialPricePerKg: pricePerKg,
        wasteFactor: config.wasteAndRiskPct,
        machineRatePerHour: config.machineRatePerHourIdr,
        timeCorrectionFactor: combo.tcf,
        postProcessPerUnit: config.postProcessingPerUnitIdr,
        setupPerLine: config.setupFeePerLineIdr,
        paymentFeeReservePct: config.paymentFeeReservePct,
        minLinePrice: config.minLinePriceIdr,
        roundingStepIdr: config.roundingStepIdr,
      },
    );
  }

  it('queues one upload-priority job per distinct request and validates the input', async () => {
    const owner = await newUser();
    const modelFileId = await newModel(owner);

    expect((await post(null, body(modelFileId))).status).toBe(401);
    expect((await post(owner, body(modelFileId, { materialCode: 'WOOD' }))).status).toBe(400);
    expect((await post(owner, body(modelFileId, { scaleFactorBp: 99 }))).status).toBe(400);
    expect((await post(owner, 'garbage')).status).toBe(400);

    const first = await enqueue(owner, modelFileId);
    const again = await enqueue(owner, modelFileId, { rotationDeg: [0, 0, 360] });
    expect(again).toBe(first);
    expect(await enqueue(owner, modelFileId, { scaleFactorBp: 20_000 })).not.toBe(first);
    const events = await ctx.db.select().from(funnelEvents).where(eq(funnelEvents.refId, modelFileId));
    // Every accepted quote request counts; the funnel later counts distinct sessions per stage.
    expect(events.map((e) => [e.event, e.sessionId])).toEqual(
      Array.from({ length: 3 }, () => ['quote_created', owner.user.id]),
    );

    const job = await queue.getJob(first);
    expect(job?.data).toMatchObject({ modelFileId, materialCode: 'PLA', source: 'upload' });
    expect(job?.priority).toBe(1);
  });

  it("answers 404 for another user's or an unknown model, and 409 while the upload is missing", async () => {
    const owner = await newUser();
    const modelFileId = await newModel(owner);
    expect((await post(await newUser(), body(modelFileId))).status).toBe(404);
    expect((await post(await newUser('curator'), body(modelFileId))).status).toBe(404);
    expect((await post(owner, body('0190a5b4-7c1e-7d2a-9f3b-1a2b3c4d5e6f'))).status).toBe(404);

    const pending = await newModel(owner, { stored: false });
    const res = await post(owner, body(pending));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ reason: 'upload_incomplete' });
  });

  it(`allows ${QUOTE_RATE.perSession} quote requests per hour per session`, async () => {
    const owner = await newUser();
    const modelFileId = await newModel(owner);
    for (let i = 0; i < QUOTE_RATE.perSession; i += 1) {
      expect((await post(owner, body(modelFileId))).status).toBe(202);
    }
    const res = await post(owner, body(modelFileId));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    // 121 sequential requests: the default 5 s is too tight while the whole suite shares the CPU.
  }, 30_000);

  it("answers 404 for another user's job and for unknown jobs, also over SSE", async () => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner));
    expect((await get(await newUser(), jobId)).status).toBe(404);
    expect((await get(await newUser('curator'), jobId)).status).toBe(404);
    expect((await get(null, jobId)).status).toBe(404);
    expect((await get(owner, `slice-${'0'.repeat(40)}`)).status).toBe(404);
    expect((await get(owner, '../etc')).status).toBe(404);
    expect((await stream(await newUser(), jobId)).status).toBe(404);

    const operator = await get(await newUser('operator'), jobId);
    expect(operator.status).toBe(200);
    expect(operator.json.state).toBe('queued');
  });

  it('streams progress and then the priced result over SSE', async () => {
    const owner = await newUser();
    const modelFileId = await newModel(owner);
    const jobId = await enqueue(owner, modelFileId);

    const res = await stream(owner, jobId);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    const sse = sseReader(res);
    expect(await sse.next()).toEqual({ event: 'progress', data: { phase: 'queued', pct: 0 } });

    const worker = startWorker();
    try {
      const seen: SseEvent[] = [];
      for (;;) {
        const next = await sse.next();
        if (next === 'closed') break;
        seen.push(next);
      }
      const progress = seen.filter((e) => e.event === 'progress').map((e) => e.data);
      expect(progress).toContainEqual({ phase: 'analyze', pct: 30 });
      expect(progress.at(-1)).toEqual({ phase: 'done', pct: 100 });
      const done = seen.at(-1);
      expect(done?.event).toBe('done');
      const result = done?.data as QuoteResult;

      const cheapest = await filament('pla-biru');
      const job = await queue.getJob(jobId);
      expect(result).toEqual({
        status: 'PASS',
        checks: [{ code: 'file_valid', status: 'PASS', message: 'ok', details: {} }],
        parts: [expect.objectContaining({ partIndex: 0, dimsMm: [20, 20, 20] })],
        modelFileId: expect.any(String),
        sliceResultId: expect.any(String),
        assessmentId: expect.any(String),
        weightG: 50,
        printTimeSeconds: 3600,
        priceIdr: await expectedPrice(cheapest.pricePerKgIdr, 1),
        provisional: true,
        expiresAt: new Date((job?.finishedOn ?? 0) + 7 * 86_400_000).toISOString(),
      });
    } finally {
      await worker.close();
    }
  });

  it('gives a reconnecting client the finished result at once, priced for the chosen colour', async () => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner));
    const worker = startWorker();
    try {
      await settle(jobId);
    } finally {
      await worker.close();
    }

    const white = await filament('pla-putih');
    const res = await get(owner, jobId, `?filamentId=${white.id}&quantity=3`);
    expect(res.status).toBe(200);
    expect(res.json.state).toBe('done');
    expect(res.json.result?.priceIdr).toBe(await expectedPrice(white.pricePerKgIdr, 3));

    const sse = sseReader(await stream(owner, jobId, `?filamentId=${white.id}&quantity=3`));
    const first = await sse.next();
    expect(first).toEqual({ event: 'done', data: res.json.result });
    expect(await sse.next()).toBe('closed');
  });

  it("returns the job's slice settings, so a reloaded page can restore the item", async () => {
    const owner = await newUser();
    const settings = {
      materialCode: 'PETG',
      presetCode: 'detail',
      scaleFactorBp: 15_000,
      rotationDeg: [90, 0, 0],
    };
    const jobId = await enqueue(owner, await newModel(owner), settings);

    const { status, json } = await get(owner, jobId);
    expect(status).toBe(200);
    expect(json.state).toBe('queued');
    expect(json.request).toEqual(settings);
  });

  it('refuses a filament of another material, an inactive one and a bad quantity', async () => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner));
    const petg = await filament('petg-putih');
    const inactive = await filament('pla-abu');
    await ctx.db.update(filaments).set({ isActive: false }).where(eq(filaments.id, inactive.id));

    for (const query of [
      `?filamentId=${petg.id}`,
      `?filamentId=${inactive.id}`,
      '?filamentId=nope',
      '?quantity=0',
      '?quantity=101',
      '?quantity=1.5',
    ]) {
      expect((await get(owner, jobId, query)).status, query).toBe(400);
      expect((await stream(owner, jobId, query)).status, query).toBe(400);
    }
    expect((await get(owner, jobId, '?quantity=100')).status).toBe(200);
  });

  it.each([
    ['reject', 'REJECT', 'Model melebihi area cetak.'],
    ['manual', 'MANUAL_REVIEW', 'Mesh perlu diperiksa manual.'],
  ] as const)('returns %s without a price and with the reason', async (behaviour, status, reason) => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner, { behaviour }));
    const worker = startWorker();
    try {
      await settle(jobId);
    } finally {
      await worker.close();
    }
    const { json } = await get(owner, jobId);
    expect(json.state).toBe('done');
    expect(json.result).toMatchObject({ status, reason, weightG: null, printTimeSeconds: null });
    expect(json.result).not.toHaveProperty('priceIdr');
    expect(json.result?.checks.map((c) => c.code)).toEqual(['file_valid', 'geometry']);
  });

  it('reports a job that failed for good without leaking the error', async () => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner, { behaviour: 'crash' }));
    const sse = sseReader(await stream(owner, jobId));
    expect((await sse.next()) as SseEvent).toMatchObject({ event: 'progress' });
    const worker = startWorker();
    try {
      let last: SseEvent | 'closed' = 'closed';
      for (;;) {
        const next = await sse.next();
        if (next === 'closed') break;
        last = next;
      }
      expect(last).toEqual({ event: 'failed', data: { reason: 'slicing_failed' } });
    } finally {
      await worker.close();
    }
    // Only the reason code and the job's own request settings: no worker error.
    const { request: _settings, ...failed } = (await get(owner, jobId)).json;
    expect(failed).toEqual({ state: 'failed', reason: 'slicing_failed' });
  });

  it('sends keepalive comments and removes its listeners when the client goes away', async () => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner));
    const before = events.listenerCount('progress');
    const beforeCompleted = events.listenerCount('completed');
    const abort = new AbortController();
    const res = await streamQuote(
      { db: ctx.db, queue, events, session: owner, keepaliveMs: 50 },
      jobId,
      new Request(`${BASE}/api/quotes/${jobId}/events`, { signal: abort.signal }),
    );
    const sse = sseReader(res);
    expect((await sse.next()) as SseEvent).toMatchObject({ event: 'progress' });
    expect(await sse.next()).toEqual({ event: 'comment', data: 'keepalive' });
    expect(events.listenerCount('progress')).toBe(before + 1);

    abort.abort();
    expect(await sse.next()).toBe('closed');
    expect(events.listenerCount('progress')).toBe(before);
    expect(events.listenerCount('completed')).toBe(beforeCompleted);
  });

  it('prices with a configured pricing revision as final, not provisional', async () => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner));
    const worker = startWorker();
    try {
      await settle(jobId);
    } finally {
      await worker.close();
    }
    const [config] = await ctx.db
      .insert(pricingConfigs)
      .values({
        wasteAndRiskPct: 0.2,
        machineRatePerHourIdr: 20_000,
        postProcessingPerUnitIdr: 3_000,
        setupFeePerLineIdr: 4_000,
        minLinePriceIdr: 10_000,
        quoteValidityDays: 3,
        isConfigured: true,
      })
      .returning();
    try {
      const { json } = await get(owner, jobId);
      const job = await queue.getJob(jobId);
      expect(json.result?.provisional).toBe(false);
      expect(json.result?.priceIdr).toBe(await expectedPrice((await filament('pla-biru')).pricePerKgIdr, 1));
      expect(json.result?.expiresAt).toBe(new Date((job?.finishedOn ?? 0) + 3 * 86_400_000).toISOString());
    } finally {
      if (config) await ctx.db.delete(pricingConfigs).where(eq(pricingConfigs.id, config.id));
    }
  });

  it('quotePrice refuses a filament that is not of the slice material', async () => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner));
    const worker = startWorker();
    try {
      await settle(jobId);
    } finally {
      await worker.close();
    }
    const outcome = (await queue.getJob(jobId))?.returnvalue as SliceOutcome;
    const sliceResultId = outcome.sliceResultIds[0] ?? '';
    const petg = await filament('petg-hitam');
    await expect(quotePrice(ctx.db, { sliceResultId, filamentId: petg.id, quantity: 1 })).rejects.toThrow(
      PriceInputError,
    );
    const black = await filament('pla-hitam');
    expect(await quotePrice(ctx.db, { sliceResultId, filamentId: black.id, quantity: 2 })).toEqual({
      priceIdr: await expectedPrice(black.pricePerKgIdr, 2),
      provisional: true,
    });
  });

  it('reports a job that finished after it was looked up as done, not failed', async () => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner));
    const stale = await queue.getJob(jobId);
    const worker = startWorker();
    try {
      await settle(jobId);
    } finally {
      await worker.close();
    }
    expect(stale?.returnvalue).toBeFalsy();
    // The first two lookups see the job as it was before it completed.
    const racy = () => {
      let calls = 0;
      return Object.assign(Object.create(queue), {
        getJob: async (id: string) => {
          calls += 1;
          return calls <= 2 ? stale : queue.getJob(id);
        },
      }) as SliceQueue;
    };

    const res = await getQuote(
      { db: ctx.db, queue: racy(), session: owner },
      jobId,
      `${BASE}/api/quotes/${jobId}`,
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as QuoteSnapshot;
    expect(json.state).toBe('done');
    expect(json.result?.priceIdr).toBeGreaterThan(0);

    const sse = sseReader(
      await streamQuote(
        { db: ctx.db, queue: racy(), events, session: owner },
        jobId,
        new Request(`${BASE}/api/quotes/${jobId}/events`),
      ),
    );
    expect(await sse.next()).toMatchObject({ event: 'done', data: { status: 'PASS' } });
  });

  it('serves a cached slice with the status and checks saved with it, not a later rotation', async () => {
    const owner = await newUser();
    const modelFileId = await newModel(owner, { behaviour: 'warn' });
    behaviours.set(`${modelFileId}:90,0,0`, 'unfit');
    const run = async (rotationDeg: [number, number, number] | null) => {
      const jobId = await enqueue(owner, modelFileId, { rotationDeg });
      const worker = startWorker();
      try {
        await settle(jobId);
      } finally {
        await worker.close();
      }
      const outcome = (await queue.getJob(jobId))?.returnvalue as SliceOutcome;
      return { outcome, result: (await get(owner, jobId)).json.result };
    };

    const first = await run(null);
    expect(first.result).toMatchObject({ status: 'WARN', checks: [{ code: 'thin_walls' }] });
    expect(first.result?.priceIdr).toBeGreaterThan(0);

    const rotated = await run([90, 0, 0]);
    expect(rotated.result).toMatchObject({
      status: 'WARN',
      reason: 'Model tidak muat; putar atau skalakan.',
    });
    expect(rotated.result).not.toHaveProperty('priceIdr');

    const again = await run(null);
    expect(again.outcome.cacheHit).toBe(true);
    expect(again.result).toMatchObject({
      status: 'WARN',
      checks: [{ code: 'thin_walls' }],
      priceIdr: first.result?.priceIdr,
      weightG: 50,
    });
  });

  it('prices multi-slot AMS slices by weighted per-slot filaments and rejects invalid filamentIds', async () => {
    const owner = await newUser();
    const jobId = await enqueue(owner, await newModel(owner, { behaviour: 'multicolor' }));
    const worker = startWorker();
    try {
      await settle(jobId);
    } finally {
      await worker.close();
    }

    const blue = await filament('pla-biru');
    const black = await filament('pla-hitam');
    const petg = await filament('petg-putih');
    const config = await latestConfig();
    const expectedWeighted = computeLinePrice(
      {
        weightGrams: 50,
        slots: [
          { weightGrams: 30, materialPricePerKg: blue.pricePerKgIdr },
          { weightGrams: 20, materialPricePerKg: black.pricePerKgIdr },
        ],
        printSeconds: 3600,
        quantity: 2,
      },
      {
        materialPricePerKg: blue.pricePerKgIdr,
        wasteFactor: config.wasteAndRiskPct,
        machineRatePerHour: config.machineRatePerHourIdr,
        timeCorrectionFactor: combo.tcf,
        postProcessPerUnit: config.postProcessingPerUnitIdr,
        setupPerLine: config.setupFeePerLineIdr,
        paymentFeeReservePct: config.paymentFeeReservePct,
        minLinePrice: config.minLinePriceIdr,
        roundingStepIdr: config.roundingStepIdr,
      },
    );

    const res = await get(owner, jobId, `?filamentIds=${blue.id},${black.id}&quantity=2`);
    expect(res.status).toBe(200);
    expect(res.json.result).toMatchObject({
      slotCount: 2,
      slotWeightsG: [30, 20],
      weightG: 50,
      priceIdr: expectedWeighted,
    });

    for (const bad of [
      `?filamentIds=${blue.id},${petg.id}`,
      '?filamentIds=not-a-uuid',
      '?filamentIds=',
      `?filamentIds=${blue.id},${blue.id},${blue.id},${blue.id},${blue.id}`,
    ]) {
      expect((await get(owner, jobId, bad)).status, bad).toBe(400);
    }
  });
});
