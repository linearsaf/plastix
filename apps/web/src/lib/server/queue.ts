import { loadEnv, valkeyEnv } from '@plastix/env';
import {
  connectionFromUrl,
  createSliceQueue,
  createSliceQueueEvents,
  QUEUE_MAINTENANCE,
  type SliceQueue,
  type SliceQueueEvents,
} from '@plastix/queue';
import { Queue } from 'bullmq';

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

/**
 * Asks the worker for a retention run now (self-service data deletion, M9-Q5). The nightly 03:00
 * run would get there anyway; this only makes "hapus" feel immediate.
 */
export async function triggerRetentionNow(): Promise<void> {
  cache.plastixMaintenanceQueue ??= new Queue(QUEUE_MAINTENANCE, {
    connection: connectionFromUrl(valkeyUrl()),
  });
  await cache.plastixMaintenanceQueue.add(
    'retention-uploads',
    {},
    { removeOnComplete: 100, removeOnFail: 100 },
  );
}
