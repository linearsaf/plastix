/** Progress a slice job reports through BullMQ; the web streams it to the customer (SSE, M6). */
export type SlicePhase = 'queued' | 'download' | 'analyze' | 'upload' | 'done';

export interface SliceProgress {
  phase: SlicePhase;
  pct: number;
}

export const PHASE_PCT: Record<SlicePhase, number> = {
  queued: 0,
  download: 10,
  analyze: 30,
  upload: 85,
  done: 100,
};

export const progressOf = (phase: SlicePhase): SliceProgress => ({ phase, pct: PHASE_PCT[phase] });
