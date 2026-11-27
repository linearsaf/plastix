import { spawnSync } from 'node:child_process';
import { Worker } from 'bullmq';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectionFromUrl } from './connection.ts';
import type { SliceJobData } from './jobs.ts';
import { createSliceQueue, enqueueSlice, PRIORITY, QUEUE_SLICE, sliceJobId } from './names.ts';

const dockerAvailable = spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;
if (!dockerAvailable && process.env.REQUIRE_DOCKER === '1')
  throw new Error('REQUIRE_DOCKER=1 but Docker is not reachable');

const job = (over: Partial<SliceJobData> = {}): SliceJobData => ({
  modelFileId: '0193a5f0-7c4e-7a8b-9c2d-1e3f4a5b6c7d',
  materialCode: 'PLA',
  presetCode: 'standar',
  nozzleMm: 0.4,
  scaleFactorBp: 10_000,
  rotationDeg: null,
  source: 'upload',
  ...over,
});

describe.skipIf(!dockerAvailable)('slice queue on Valkey', () => {
  let valkey: StartedTestContainer;
  let url: string;
  beforeAll(async () => {
    valkey = await new GenericContainer('valkey/valkey:9-alpine').withExposedPorts(6379).start();
    url = `redis://${valkey.getHost()}:${valkey.getMappedPort(6379)}`;
  }, 180_000);
  afterAll(async () => valkey?.stop());

  it('runs customer uploads before catalog pre-slices that were queued earlier', async () => {
    const queue = createSliceQueue(url, { prefix: 'order' });
    await enqueueSlice(queue, job({ presetCode: 'detail', source: 'preslice' }));
    await enqueueSlice(queue, job({ presetCode: 'kuat', source: 'preslice' }));
    await enqueueSlice(queue, job({ presetCode: 'cepat', source: 'upload' }));
    const order: string[] = [];
    const worker = new Worker<SliceJobData>(
      QUEUE_SLICE,
      async (j) => {
        order.push(`${j.data.source}:${j.data.presetCode}`);
      },
      { connection: connectionFromUrl(url), prefix: 'order', concurrency: 1 },
    );
    await new Promise<void>((done) => worker.on('drained', () => done()));
    await worker.close();
    await queue.close();
    expect(order[0]).toBe('upload:cepat');
    expect(order).toHaveLength(3);
  });

  it('enqueues identical work once and promotes a waiting pre-slice when a customer asks for it', async () => {
    const queue = createSliceQueue(url, { prefix: 'dedup' });
    const first = await enqueueSlice(queue, job({ source: 'preslice' }));
    const second = await enqueueSlice(queue, job({ source: 'upload' }));
    expect(second).toBe(first);
    expect(first).toBe(sliceJobId(job()));
    expect(first).not.toContain(':');
    expect(await queue.count()).toBe(1);
    const stored = await queue.getJob(first);
    expect(stored?.priority).toBe(PRIORITY.upload);
    await queue.close();
  });

  it('queues the work again once the earlier job has finished or failed', async () => {
    const queue = createSliceQueue(url, { prefix: 'rerun', backoffDelayMs: 1 });
    let fail = true;
    const worker = new Worker<SliceJobData>(
      QUEUE_SLICE,
      async () => {
        if (fail) throw new Error('sandbox down');
      },
      { connection: connectionFromUrl(url), prefix: 'rerun', concurrency: 1 },
    );
    const settled = () =>
      new Promise<string>((done) => {
        worker.once('completed', () => done('completed'));
        worker.on('failed', (j) => {
          if (j && j.attemptsMade >= 3) done('failed');
        });
      });
    const failed = settled();
    const id = await enqueueSlice(queue, job());
    expect(await failed).toBe('failed');
    fail = false;
    const completed = settled();
    expect(await enqueueSlice(queue, job())).toBe(id);
    expect(await completed).toBe('completed');
    const again = settled();
    await enqueueSlice(queue, job());
    expect(await again).toBe('completed');
    await worker.close();
    await queue.close();
  });

  it('rejects invalid job data before it reaches Valkey', async () => {
    const queue = createSliceQueue(url, { prefix: 'invalid' });
    await expect(enqueueSlice(queue, job({ scaleFactorBp: 5 }))).rejects.toThrow();
    expect(await queue.count()).toBe(0);
    await queue.close();
  });
});

describe('connectionFromUrl', () => {
  it('parses host, port, credentials, db and tls', () => {
    expect(connectionFromUrl('rediss://user:p%40ss@valkey.internal:6380/2')).toEqual({
      host: 'valkey.internal',
      port: 6380,
      username: 'user',
      password: 'p@ss',
      db: 2,
      tls: {},
    });
    expect(connectionFromUrl('redis://localhost:6379')).toEqual({ host: 'localhost', port: 6379, db: 0 });
  });
});
