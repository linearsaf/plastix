import { z } from 'zod';

/** Progress a slice job reports through BullMQ; the web streams it to the customer (SSE, M6). */
export const SLICE_PHASES = ['queued', 'download', 'analyze', 'upload', 'done'] as const;
export type SlicePhase = (typeof SLICE_PHASES)[number];

export const sliceProgress = z.object({ phase: z.enum(SLICE_PHASES), pct: z.number().min(0).max(100) });
export type SliceProgress = z.output<typeof sliceProgress>;

export const PHASE_PCT: Record<SlicePhase, number> = {
  queued: 0,
  download: 10,
  analyze: 30,
  upload: 85,
  done: 100,
};

export const progressOf = (phase: SlicePhase): SliceProgress => ({ phase, pct: PHASE_PCT[phase] });

/** Return value of a slice job. Business outcomes complete the job; only infra errors fail it. */
export const sliceOutcome = z.object({
  status: z.enum(['PASS', 'WARN', 'MANUAL_REVIEW', 'REJECT']),
  sliceResultIds: z.array(z.string()),
  cacheHit: z.boolean(),
  reason: z.string().optional(),
});
export type SliceOutcome = z.output<typeof sliceOutcome>;
