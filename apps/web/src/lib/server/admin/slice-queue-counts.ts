import { getSliceQueue } from '../queue.ts';

export type SliceQueueCounts = { waiting: number; active: number; failed: number };

/**
 * Slicing backlog for the /admin overview. Valkey being down must not take the page with it,
 * so the call gives up after a second and the overview shows "unknown".
 */
export async function sliceQueueCounts(timeoutMs = 1000): Promise<SliceQueueCounts | null> {
  try {
    const counts = await Promise.race([
      getSliceQueue().getJobCounts('waiting', 'prioritized', 'delayed', 'active', 'failed'),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    if (!counts) return null;
    return {
      waiting: (counts.waiting ?? 0) + (counts.prioritized ?? 0) + (counts.delayed ?? 0),
      active: counts.active ?? 0,
      failed: counts.failed ?? 0,
    };
  } catch {
    return null;
  }
}
