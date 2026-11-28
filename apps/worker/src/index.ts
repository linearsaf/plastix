import { catalogItems, createDb } from '@plastix/db';
import { connectionFromUrl, QUEUE_SLICE, type SliceJobData } from '@plastix/queue';
import { createMeiliClient, syncCatalogItem } from '@plastix/search';
import { createStorage } from '@plastix/storage';
import { Worker } from 'bullmq';
import { and, eq } from 'drizzle-orm';
import { loadWorkerEnv, type WorkerEnv } from './env.ts';
import { processSlice, type SliceOutcome } from './slice/processor.ts';
import { createJobsDirFromEnv, createSlicerTransport } from './slicer/create-transport.ts';

/** One slice at a time: the sandbox is CPU-bound and the queue order carries the priorities. */
export function startWorker(env: WorkerEnv) {
  const { db, close: closeDb } = createDb(env.database.DATABASE_URL, { max: 4 });
  const meili = env.meilisearch ? createMeiliClient(env.meilisearch) : null;
  const deps = {
    db,
    storage: createStorage(env.storage, { appUrl: env.app.APP_URL }),
    transport: createSlicerTransport(env.slicer),
    jobsDir: createJobsDirFromEnv(env.slicer),
    onSliceComplete: async ({
      modelFileId,
      source,
    }: {
      modelFileId: string;
      source: SliceJobData['source'];
    }) => {
      if (source !== 'preslice' || !meili) return;
      const rows = await db
        .select({ id: catalogItems.id })
        .from(catalogItems)
        .where(and(eq(catalogItems.modelFileId, modelFileId), eq(catalogItems.status, 'PUBLISHED')));
      for (const row of rows) {
        try {
          await syncCatalogItem(db, meili, row.id);
        } catch (err) {
          console.warn(
            `[worker] meilisearch sync failed for ${row.id}:`,
            err instanceof Error ? err.message : err,
          );
        }
      }
    },
  };
  const worker = new Worker<SliceJobData, SliceOutcome>(QUEUE_SLICE, (job) => processSlice(job, deps), {
    connection: connectionFromUrl(env.valkey.VALKEY_URL),
    concurrency: 1,
  });
  worker.on('failed', (job, err) =>
    console.error(`[worker] ${job?.id} failed (attempt ${job?.attemptsMade}):`, err.message),
  );
  worker.on('completed', (job, outcome) =>
    console.log(`[worker] ${job.id} ${outcome.status}${outcome.cacheHit ? ' (cache)' : ''}`),
  );

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await worker.close();
    await closeDb();
  };
  return { worker, stop };
}

if (import.meta.main) {
  const { stop } = startWorker(loadWorkerEnv());
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      stop().then(
        () => process.exit(0),
        (err) => {
          console.error(err);
          process.exit(1);
        },
      );
    });
  }
  console.log('[worker] listening on queue', QUEUE_SLICE);
}
