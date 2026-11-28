import { createHash } from 'node:crypto';
import { Queue, QueueEvents } from 'bullmq';
import { normalizeRotation } from './cache-key.ts';
import { connectionFromUrl } from './connection.ts';
import { type SliceJobData, sliceJobData } from './jobs.ts';

export const QUEUE_SLICE = 'slice';
export const QUEUE_MAINTENANCE = 'maintenance';
/** Lower runs first: a customer waiting on a quote beats catalog pre-slicing. */
export const PRIORITY = { upload: 1, preslice: 10 } as const;

export type SliceQueue = Queue<SliceJobData>;

export function createSliceQueue(
  valkeyUrl: string,
  options: { prefix?: string; backoffDelayMs?: number } = {},
): SliceQueue {
  return new Queue<SliceJobData>(QUEUE_SLICE, {
    connection: connectionFromUrl(valkeyUrl),
    ...(options.prefix && { prefix: options.prefix }),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: options.backoffDelayMs ?? 5_000 },
      removeOnComplete: { age: 3_600, count: 1_000 },
      removeOnFail: { age: 7 * 24 * 3_600 },
    },
  });
}

export type SliceQueueEvents = QueueEvents;

/** Listens to the slice queue's event stream (progress, completed, failed) from any worker. */
export function createSliceQueueEvents(valkeyUrl: string, options: { prefix?: string } = {}): QueueEvents {
  return new QueueEvents(QUEUE_SLICE, {
    connection: connectionFromUrl(valkeyUrl),
    ...(options.prefix && { prefix: options.prefix }),
  });
}

/** Same work ⇒ same id (BullMQ ids must not contain ":"), so the web can follow a job after reconnecting. */
export function sliceJobId(data: SliceJobData): string {
  const work = [
    data.modelFileId,
    data.materialCode,
    data.presetCode,
    data.nozzleMm,
    data.scaleFactorBp,
    normalizeRotation(data.rotationDeg),
  ];
  return `slice-${createHash('sha256').update(JSON.stringify(work)).digest('hex').slice(0, 40)}`;
}

/**
 * Adds a slice job once. If identical work is already waiting as a pre-slice and a customer now
 * asks for it, the waiting job is promoted to the upload priority instead of queueing twice.
 * A finished or failed job with the same id is replaced, so the work runs again (a completed
 * slice comes back from the cache; a failed one gets a fresh set of attempts).
 */
export async function enqueueSlice(queue: SliceQueue, input: SliceJobData): Promise<string> {
  const data = sliceJobData.parse(input);
  const jobId = sliceJobId(data);
  const priority = PRIORITY[data.source];
  const existing = await queue.getJob(jobId);
  if (existing) {
    const state = await existing.getState();
    if (state !== 'completed' && state !== 'failed') {
      if (priority < existing.priority && (state === 'waiting' || state === 'prioritized')) {
        await existing.changePriority({ priority });
      }
      return jobId;
    }
    await existing.remove();
  }
  await queue.add(QUEUE_SLICE, data, { jobId, priority });
  return jobId;
}
