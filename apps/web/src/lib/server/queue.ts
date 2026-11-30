import { loadEnv, valkeyEnv } from '@plastix/env';
import {
  connectionFromUrl,
  createSliceQueue,
  createSliceQueueEvents,
  QUEUE_MAINTENANCE,
  type SliceQueue,
  type SliceQueueEvents,
  sliceOutcome,
} from '@plastix/queue';
import { Queue } from 'bullmq';
import type { RequoteJob } from './reorder.ts';

// One queue and one event listener per server process, built on first use so `next build` never
// needs VALKEY_URL. Every SSE client shares the same QueueEvents connection.
const cache = globalThis as unknown as {
  plastixMaintenanceQueue?: Queue;
  plastixSliceQueue?: SliceQueue;
  plastixSliceEvents?: SliceQueueEvents;
};

const valkeyUrl = () => loadEnv(valkeyEnv, process.env).VALKEY_URL;

export function getSliceQueue(): SliceQueue {
  cache.plastixSliceQueue ??= createSliceQueue(valkeyUrl());
  return cache.plastixSliceQueue;
}

export function getSliceQueueEvents(): SliceQueueEvents {
  if (!cache.plastixSliceEvents) {
    const events = createSliceQueueEvents(valkeyUrl());
    // One listener set per open SSE stream; their number is bounded by the connections.
    events.setMaxListeners(0);
    // Without a listener an 'error' event would crash the process; BullMQ reconnects by itself.
    events.on('error', (err) => console.error('[quotes] queue events:', err.message));
    cache.plastixSliceEvents = events;
  }
  return cache.plastixSliceEvents;
}

const maintenanceQueue = (): Queue => {
  cache.plastixMaintenanceQueue ??= new Queue(QUEUE_MAINTENANCE, {
    connection: connectionFromUrl(valkeyUrl()),
  });
  return cache.plastixMaintenanceQueue;
};

/**
 * Asks the worker for a retention run now (self-service data deletion, M9-Q5). The nightly 03:00
 * run would get there anyway; this only makes "hapus" feel immediate.
 */
export async function triggerRetentionNow(): Promise<void> {
  await maintenanceQueue().add('retention-uploads', {}, { removeOnComplete: 100, removeOnFail: 100 });
}

/**
 * Asks the worker to re-check one order's J&T tracking now. No fixed jobId on purpose: a retained
 * completed job with the same id would turn later adds into silent no-ops, so de-duplication is the
 * `tracking_checked_at` throttle in refreshTracking.
 */
export async function triggerTrackingNow(orderId: string): Promise<void> {
  await maintenanceQueue().add('track-shipments', { orderId }, { removeOnComplete: 100, removeOnFail: 100 });
}

/** Reads a slice job without touching it: enqueueSlice would restart a finished job, polling must not. */
export async function sliceJobResult(jobId: string): Promise<RequoteJob> {
  const job = await getSliceQueue().getJob(jobId);
  if (!job) return { state: 'failed' };
  const state = await job.getState();
  if (state === 'failed') return { state: 'failed' };
  if (state !== 'completed') return { state: 'pending' };
  const outcome = sliceOutcome.safeParse(job.returnvalue);
  if (!outcome.success) return { state: 'pending' };
  const sliceable = outcome.data.status === 'PASS' || outcome.data.status === 'WARN';
  return {
    state: 'done',
    modelFileId: job.data.modelFileId,
    sliceResultId: sliceable ? (outcome.data.sliceResultIds[0] ?? null) : null,
  };
}
