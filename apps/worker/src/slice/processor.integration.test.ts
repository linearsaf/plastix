import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { assessments, modelFiles, seed, sliceResults } from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import {
  connectionFromUrl,
  createSliceQueue,
  enqueueSlice,
  QUEUE_SLICE,
  type SliceJobData,
} from '@plastix/queue';
import { buildUploadKey, FsStorageDriver } from '@plastix/storage';
import { Worker } from 'bullmq';
import { eq } from 'drizzle-orm';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createJobsDir, type JobsDir } from '../slicer/jobs-dir.ts';
import type {
  AssessAndSliceInput,
  AssessAndSliceResult,
  MakePreviewInput,
  MakePreviewResult,
} from '../slicer/protocol.ts';
import { asciiCubeStl } from '../slicer/test-meshes.ts';
import { type SlicerTransport, SlicerTransportError } from '../slicer/transport.ts';
import { processSlice, type SliceDeps, type SliceJobLike } from './processor.ts';

const PROFILE = '02.09.02.62+stock';

type Behaviour = 'pass' | 'manual' | 'unreachable-twice' | 'multicolor';

/** Stands in for the sandbox: writes a fake .gcode.3mf where the real one would land. */
class FakeTransport implements SlicerTransport {
  calls = 0;
  behaviour: Behaviour = 'pass';
  lastReq: AssessAndSliceInput | undefined;
  readonly jobs: JobsDir;

  constructor(jobs: JobsDir) {
    this.jobs = jobs;
  }

  async health() {
    return { bambuVersion: '02.09.02.62', profileVersion: PROFILE };
  }

  async makePreview(req: MakePreviewInput): Promise<MakePreviewResult> {
    await mkdir(dirname(this.jobs.toHost(req.outputPath)), { recursive: true });
    await writeFile(this.jobs.toHost(req.outputPath), 'glTF-preview-bytes');
    return { outputPath: req.outputPath, faceCount: 12, dimsMm: [20, 20, 20] };
  }

  async assessAndSlice(req: AssessAndSliceInput): Promise<AssessAndSliceResult> {
    this.calls += 1;
    this.lastReq = req;
    if (this.behaviour === 'unreachable-twice' && this.calls <= 2) {
      throw new SlicerTransportError('unreachable', 'sandbox down');
    }
    if (!existsSync(this.jobs.toHost(req.inputPath))) throw new Error('model was not downloaded');
    const output = `${req.outputDir}/slices/part_000/part_000.gcode.3mf`;
    await mkdir(dirname(this.jobs.toHost(output)), { recursive: true });
    await writeFile(this.jobs.toHost(output), 'gcode-3mf-bytes');
    const manual = this.behaviour === 'manual';
    return {
      overallStatus: manual ? 'MANUAL_REVIEW' : 'PASS',
      analysis: {
        status: manual ? 'MANUAL_REVIEW' : 'PASS',
        checks: [{ code: 'file_valid', status: 'PASS', message: 'ok', details: {} }],
        parts: [
          {
            partIndex: 0,
            partName: 'part_000',
            dimsMm: [20, 20, 20],
            volumeCm3: 8,
            faceCount: 12,
            isRepaired: false,
            status: 'PASS',
          },
        ],
      },
      slices: [
        manual
          ? {
              partIndex: 0,
              status: 'MANUAL_REVIEW',
              profileVersion: PROFILE,
              error: 'Bambu Studio CLI gagal',
              slicerWarnings: [],
              weightGrams: undefined,
              slotCount: undefined,
              slotWeightsGrams: undefined,
              printTimeSeconds: undefined,
              filamentMeters: undefined,
              layerCount: undefined,
              output3mfPath: undefined,
              elapsedMs: undefined,
            }
          : {
              partIndex: 0,
              status: 'PASS',
              weightGrams: this.behaviour === 'multicolor' ? 26.62 : 3.72,
              slotCount: this.behaviour === 'multicolor' ? 2 : undefined,
              slotWeightsGrams: this.behaviour === 'multicolor' ? [16.47, 10.15] : undefined,
              printTimeSeconds: 559,
              filamentMeters: 1.2,
              layerCount: 100,
              slicerWarnings: [],
              output3mfPath: output,
              profileVersion: PROFILE,
              elapsedMs: 80,
              error: undefined,
            },
      ],
    };
  }
}

describe.skipIf(!dockerAvailable)('slice processor', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let root: string;
  let deps: SliceDeps;
  let transport: FakeTransport;
  let jobsHost: string;
  let modelFileId: string;

  const data = (over: Partial<SliceJobData> = {}): SliceJobData => ({
    modelFileId,
    materialCode: 'PLA',
    presetCode: 'standar',
    nozzleMm: 0.4,
    scaleFactorBp: 10_000,
    rotationDeg: null,
    source: 'upload',
    ...over,
  });
  const progress: unknown[] = [];
  const job = (d: SliceJobData, id = `slice-${Math.random().toString(36).slice(2)}`): SliceJobLike => ({
    id,
    data: d,
    updateProgress: async (p) => {
      progress.push(p);
    },
  });

  beforeAll(async () => {
    ctx = await startMigratedDb();
    await seed(ctx.db);
    root = await mkdtemp(join(tmpdir(), 'plastix-worker-'));
    jobsHost = join(root, 'jobs');
    const storage = new FsStorageDriver({
      rootDir: join(root, 'storage'),
      baseUrl: 'http://localhost:3000',
      hmacSecret: 'f4c2a9e7b1d36058a2c4e6f8b0d1a3c5',
    });
    const jobs = createJobsDir({ hostDir: jobsHost, sandboxDir: '/var/slicer-jobs' });
    transport = new FakeTransport(jobs);
    deps = { db: ctx.db, storage, transport, jobsDir: jobs };
  }, 180_000);
  afterAll(async () => {
    await ctx?.stop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  beforeEach(async () => {
    transport.calls = 0;
    transport.behaviour = 'pass';
    progress.length = 0;
    const body = Buffer.from(asciiCubeStl(20));
    const storageKey = buildUploadKey(`m${Date.now()}${Math.random().toString(36).slice(2, 8)}`, 'stl');
    await deps.storage.putObject({ key: storageKey, body });
    const [row] = await ctx.db
      .insert(modelFiles)
      .values({
        originalFilename: 'cube.stl',
        sha256: createHash('sha256').update(body).digest('hex'),
        format: 'stl',
        sizeBytes: body.length,
        storageKey,
      })
      .returning();
    modelFileId = row?.id ?? '';
  });

  it('PASS stores slice_results, the assessment and the G-code, and reports progress', async () => {
    const outcome = await processSlice(job(data()), deps);
    expect(outcome).toMatchObject({ status: 'PASS', cacheHit: false });
    const [result] = await ctx.db
      .select()
      .from(sliceResults)
      .where(eq(sliceResults.modelFileId, modelFileId));
    expect(result).toMatchObject({
      filamentWeightG: 3.72,
      printTimeSeconds: 559,
      layerCount: 100,
      profileVersion: PROFILE,
      orientationHash: 'auto',
      scaleFactorBp: 10_000,
    });
    expect(outcome.sliceResultIds).toEqual([result?.id]);
    expect(result?.partsJson).toHaveLength(1);
    expect(result?.outputStorageKey && (await deps.storage.headObject(result.outputStorageKey)).exists).toBe(
      true,
    );
    const [assessment] = await ctx.db
      .select()
      .from(assessments)
      .where(eq(assessments.modelFileId, modelFileId));
    expect(assessment?.status).toBe('PASS');
    expect(progress.map((p) => (p as { phase: string }).phase)).toEqual([
      'download',
      'analyze',
      'upload',
      'done',
    ]);
  });

  it('a cache hit skips the sandbox', async () => {
    await processSlice(job(data()), deps);
    const again = await processSlice(job(data({ rotationDeg: [0, 0, 360] })), deps);
    expect(again).toMatchObject({ status: 'PASS', cacheHit: true });
    expect(transport.calls).toBe(1);
  });

  it('re-slices when the cached row lost its G-code', async () => {
    const first = await processSlice(job(data()), deps);
    const [row] = await ctx.db.select().from(sliceResults).where(eq(sliceResults.modelFileId, modelFileId));
    if (!row?.outputStorageKey) throw new Error('slice row');
    // What the G-code retention job leaves behind.
    await deps.storage.deleteObject(row.outputStorageKey);
    await ctx.db
      .update(sliceResults)
      .set({
        outputStorageKey: null,
        partsJson: row.partsJson.map((p) => ({ ...p, outputStorageKey: '' })),
        gcodePurgedAt: new Date(),
      })
      .where(eq(sliceResults.id, row.id));

    const again = await processSlice(job(data()), deps);

    expect(transport.calls).toBe(2);
    expect(again).toEqual({ status: 'PASS', sliceResultIds: [row.id], cacheHit: false });
    expect(first.sliceResultIds).toEqual([row.id]);
    const rows = await ctx.db.select().from(sliceResults).where(eq(sliceResults.modelFileId, modelFileId));
    expect(rows).toHaveLength(1);
    const [refilled] = rows;
    expect(refilled?.gcodePurgedAt).toBeNull();
    expect(refilled?.outputStorageKey).toMatch(/^slices\/.+\.gcode\.3mf$/);
    expect(refilled?.partsJson.map((p) => p.outputStorageKey)).toEqual([refilled?.outputStorageKey]);
    expect((await deps.storage.headObject(refilled?.outputStorageKey ?? '')).exists).toBe(true);
    // A live cached row is a plain cache hit again.
    expect(await processSlice(job(data()), deps)).toMatchObject({ cacheHit: true, sliceResultIds: [row.id] });
    expect(transport.calls).toBe(2);
  });

  it('rejects a file whose bytes no longer match the declared sha256, without calling the sandbox', async () => {
    const [row] = await ctx.db.select().from(modelFiles).where(eq(modelFiles.id, modelFileId));
    await deps.storage.putObject({ key: row?.storageKey ?? '', body: Buffer.from(asciiCubeStl(30)) });
    const outcome = await processSlice(job(data(), 'slice-hash-mismatch'), deps);
    expect(outcome).toEqual({
      status: 'REJECT',
      sliceResultIds: [],
      cacheHit: false,
      reason: 'File berubah setelah diunggah.',
    });
    expect(transport.calls).toBe(0);
    const rows = await ctx.db.select().from(sliceResults).where(eq(sliceResults.modelFileId, modelFileId));
    expect(rows).toHaveLength(0);
    const left = existsSync(jobsHost) ? await readdir(jobsHost) : [];
    expect(left).toEqual([]);
  });

  it('a different rotation is a different slice', async () => {
    await processSlice(job(data()), deps);
    await processSlice(job(data({ rotationDeg: [0, 0, 90] })), deps);
    expect(transport.calls).toBe(2);
    const rows = await ctx.db.select().from(sliceResults).where(eq(sliceResults.modelFileId, modelFileId));
    expect(rows.map((r) => r.orientationHash).sort()).toEqual(['0,0,90', 'auto']);
  });

  it('two identical jobs in parallel leave one slice_results row with the same id', async () => {
    const [a, b] = await Promise.all([processSlice(job(data()), deps), processSlice(job(data()), deps)]);
    const rows = await ctx.db.select().from(sliceResults).where(eq(sliceResults.modelFileId, modelFileId));
    expect(rows).toHaveLength(1);
    expect(a.sliceResultIds).toEqual(b.sliceResultIds);
  });

  it('MANUAL_REVIEW from the sandbox completes without a slice result', async () => {
    transport.behaviour = 'manual';
    const outcome = await processSlice(job(data()), deps);
    expect(outcome).toMatchObject({ status: 'MANUAL_REVIEW', sliceResultIds: [], cacheHit: false });
    expect(transport.calls).toBe(1);
    const [assessment] = await ctx.db
      .select()
      .from(assessments)
      .where(eq(assessments.modelFileId, modelFileId));
    expect(assessment?.status).toBe('MANUAL_REVIEW');
  });

  it('a missing or deleted model file ends as REJECT', async () => {
    await ctx.db.update(modelFiles).set({ deletedAt: new Date() }).where(eq(modelFiles.id, modelFileId));
    expect(await processSlice(job(data()), deps)).toMatchObject({ status: 'REJECT', sliceResultIds: [] });
    const unknown = data({ modelFileId: '0193a5f0-7c4e-7a8b-9c2d-1e3f4a5b6c7d' });
    expect(await processSlice(job(unknown), deps)).toMatchObject({ status: 'REJECT' });
    expect(transport.calls).toBe(0);
  });

  it('an inactive nozzle ends as REJECT', async () => {
    expect(await processSlice(job(data({ nozzleMm: 0.6 })), deps)).toMatchObject({ status: 'REJECT' });
  });

  it('persists slotCount and slotWeightsJson and forwards supportsMultiColor', async () => {
    transport.behaviour = 'multicolor';
    const outcome = await processSlice(job(data({ materialCode: 'PLA' })), deps);
    expect(outcome).toMatchObject({ status: 'PASS', cacheHit: false });
    expect(transport.lastReq?.supportsMultiColor).toBe(true);
    const [result] = await ctx.db
      .select()
      .from(sliceResults)
      .where(eq(sliceResults.modelFileId, modelFileId));
    expect(result).toMatchObject({
      slotCount: 2,
      slotWeightsJson: [16.47, 10.15],
      filamentWeightG: 26.62,
    });
  });

  it('generates and stores preview GLB + invokes onSliceComplete for CATALOG preslices', async () => {
    await ctx.db.update(modelFiles).set({ sourceType: 'CATALOG' }).where(eq(modelFiles.id, modelFileId));
    const hooks: Array<{ modelFileId: string; source: string }> = [];
    const outcome = await processSlice(job(data({ source: 'preslice' })), {
      ...deps,
      onSliceComplete: async (info) => {
        hooks.push(info);
      },
    });
    expect(outcome.status).toBe('PASS');
    const [updatedModel] = await ctx.db.select().from(modelFiles).where(eq(modelFiles.id, modelFileId));
    expect(updatedModel?.previewStorageKey).toMatch(/^previews\/.+\.glb$/);
    expect(updatedModel?.dimXMm).toBe(20);
    expect(hooks).toEqual([{ modelFileId, source: 'preslice' }]);
  });

  it('removes the job dir afterwards, also on failure', async () => {
    await processSlice(job(data(), 'slice-cleanup-ok'), deps);
    transport.behaviour = 'unreachable-twice';
    transport.calls = 0;
    await expect(processSlice(job(data({ presetCode: 'kuat' }), 'slice-cleanup-fail'), deps)).rejects.toThrow(
      SlicerTransportError,
    );
    const left = existsSync(jobsHost) ? await readdir(jobsHost) : [];
    expect(left).toEqual([]);
  });

  describe('on a real queue', () => {
    let valkey: StartedTestContainer;
    beforeAll(async () => {
      valkey = await new GenericContainer('valkey/valkey:9-alpine').withExposedPorts(6379).start();
    }, 180_000);
    afterAll(async () => valkey?.stop());

    it('retries transport errors and succeeds on the third attempt', async () => {
      transport.behaviour = 'unreachable-twice';
      const url = `redis://${valkey.getHost()}:${valkey.getMappedPort(6379)}`;
      const queue = createSliceQueue(url, { prefix: 'retry', backoffDelayMs: 10 });
      const worker = new Worker<SliceJobData>(QUEUE_SLICE, (j) => processSlice(j, deps), {
        connection: connectionFromUrl(url),
        prefix: 'retry',
        concurrency: 1,
      });
      const done = new Promise<unknown>((resolve, reject) => {
        worker.on('completed', (_j, value) => resolve(value));
        worker.on('failed', (j, err) => {
          if (j && j.attemptsMade >= 3) reject(err);
        });
      });
      await enqueueSlice(queue, data({ presetCode: 'cepat' }));
      expect(await done).toMatchObject({ status: 'PASS' });
      expect(transport.calls).toBe(3);
      await worker.close();
      await queue.close();
    });
  });
});
