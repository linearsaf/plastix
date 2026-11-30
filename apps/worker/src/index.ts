import { catalogItems, createDb } from '@taktils/db';
import { createMailer } from '@taktils/mail';
import { connectionFromUrl, QUEUE_MAINTENANCE, QUEUE_SLICE, type SliceJobData } from '@taktils/queue';
import { createMeiliClient, syncCatalogItem } from '@taktils/search';
import { createStorage } from '@taktils/storage';
import { Queue, Worker } from 'bullmq';
import { and, eq } from 'drizzle-orm';
import { loadWorkerEnv, type WorkerEnv } from './env.ts';
import { purgeOrderGcode } from './maintenance/gcode-retention.ts';
import { purgeExpiredUploads } from './maintenance/retention.ts';
import { expireUnpaidOrders } from './orders/expire-orders.ts';
import { parseTrackShipmentsJob, trackShipments } from './shipping/track-shipments.ts';
import { createTracker, describeTracker } from './shipping/tracker.ts';
import { processSlice, type SliceOutcome } from './slice/processor.ts';
import { createJobsDirFromEnv, createSlicerTransport } from './slicer/create-transport.ts';

/** One slice at a time: the sandbox is CPU-bound and the queue order carries the priorities. */
export function startWorker(env: WorkerEnv) {
  const { db, close: closeDb } = createDb(env.database.DATABASE_URL, { max: 4 });
  const meili = env.meilisearch ? createMeiliClient(env.meilisearch) : null;
  const storage = createStorage(env.storage, { appUrl: env.app.APP_URL });
  const jobsDir = createJobsDirFromEnv(env.slicer);
  const deps = {
    db,
    storage,
    transport: createSlicerTransport(env.slicer),
    jobsDir,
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

  const mailer = env.mail ? createMailer(env.mail) : null;
  const maintenanceQueue = new Queue(QUEUE_MAINTENANCE, {
    connection: connectionFromUrl(env.valkey.VALKEY_URL),
  });
  const tracker = createTracker(env);
  console.log(`[worker] shipment tracker: ${describeTracker(env)}`);
  const schedules = [
    // Unpaid orders lapse 24 h after checkout.
    { id: 'expire-unpaid-orders', pattern: '*/5 * * * *' },
    // PRD §10: daily retention at 03:00 Jakarta, when nobody is uploading.
    { id: 'retention-uploads', pattern: '0 3 * * *' },
    // J&T tracking through RajaOngkir four times a day (07, 11, 15, 19 Jakarta).
    { id: 'track-shipments', pattern: '0 7,11,15,19 * * *' },
  ];
  for (const { id, pattern } of schedules) {
    void maintenanceQueue
      .upsertJobScheduler(id, { pattern, tz: 'Asia/Jakarta' }, { name: id, data: {} })
      .catch((err) => {
        console.warn(`[worker] scheduler ${id} failed:`, err instanceof Error ? err.message : err);
      });
  }

  const maintenanceWorker = new Worker(
    QUEUE_MAINTENANCE,
    async (job) => {
      if (job.name === 'expire-unpaid-orders') {
        return expireUnpaidOrders(db, { appUrl: env.app.APP_URL, mailer });
      }
      if (job.name === 'track-shipments') {
        // Scheduled runs carry `{}`; the web adds `{ orderId }` to refresh a single order.
        const options = parseTrackShipmentsJob(job.data);
        if (!options) {
          console.warn('[worker] track-shipments ignored a malformed job payload');
          return null;
        }
        const outcome = await trackShipments(db, { tracker, mailer, appUrl: env.app.APP_URL }, options);
        console.log(
          `[worker] tracking: ${outcome.checked} checked, ${outcome.changed} changed, ${outcome.completedOrderNumbers.length} completed, ${outcome.errors} errors`,
        );
        return outcome;
      }
      if (job.name === 'retention-uploads') {
        const uploads = await purgeExpiredUploads(db, storage);
        // G-code of closed orders (M10-Q2), after uploads so deleted files' slices are already gone.
        const gcode = await purgeOrderGcode(db, storage);
        // Scratch dirs left by crashed slices; a live slice never runs for 24 h (timeout 300 s).
        const scratchDirs = await jobsDir.pruneStale(24 * 3600 * 1000);
        console.log(
          `[worker] retention: ${uploads.files} uploads, ${uploads.objects} objects, ${gcode.slices} G-code slices (${gcode.objects} objects), ${scratchDirs.length} scratch dirs`,
        );
        return {
          ...uploads,
          gcodeSlices: gcode.slices,
          gcodeObjects: gcode.objects,
          errors: [...uploads.errors, ...gcode.errors],
          scratchDirs: scratchDirs.length,
        };
      }
      return null;
    },
    {
      connection: connectionFromUrl(env.valkey.VALKEY_URL),
      concurrency: 1,
    },
  );
  maintenanceWorker.on('failed', (job, err) =>
    console.error(`[worker] maintenance ${job?.name} failed:`, err.message),
  );

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await worker.close();
    await maintenanceWorker.close();
    await maintenanceQueue.close();
    await closeDb();
  };
  return { worker, maintenanceWorker, maintenanceQueue, stop };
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
  console.log('[worker] listening on queues', QUEUE_SLICE, QUEUE_MAINTENANCE);
}
