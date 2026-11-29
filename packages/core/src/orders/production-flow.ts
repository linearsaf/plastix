import type { OrderEvent, OrderStatus } from './state-machine.ts';

/** Mirrors `production_job_status` in the database. */
export type JobStatus = 'QUEUED' | 'PRINTING' | 'QC' | 'COMPLETED' | 'FAILED';

export type JobSnapshot = { orderItemId: string; attemptNumber: number; status: JobStatus };

/** Order statuses the production queue drives; QC onwards is moved by hand (M9-Q1). */
export type ProductionStatus = 'queued' | 'printing' | 'qc';

/** A failed print becomes a new attempt; only the newest attempt per order item counts. */
export function latestAttempts(jobs: readonly JobSnapshot[]): JobSnapshot[] {
  const byItem = new Map<string, JobSnapshot>();
  for (const j of jobs) {
    const current = byItem.get(j.orderItemId);
    if (!current || j.attemptNumber > current.attemptNumber) byItem.set(j.orderItemId, j);
  }
  return [...byItem.values()];
}

const isDone = (s: JobStatus) => s === 'COMPLETED' || s === 'QC';

/**
 * Where the order belongs given its jobs. Nothing here starts a print: a job only reaches
 * PRINTING when Saf presses "Mulai cetak" after sending it from Bambu Studio on the PC.
 */
export function productionTarget(jobs: readonly JobSnapshot[]): ProductionStatus | null {
  const latest = latestAttempts(jobs);
  if (latest.length === 0) return null;
  if (latest.every((j) => isDone(j.status))) return 'qc';
  if (latest.some((j) => j.status === 'PRINTING' || isDone(j.status))) return 'printing';
  return 'queued';
}

/** Order statuses the queue may move away from; QC onwards belongs to staff. */
type DrivenStatus = 'paid' | 'queued' | 'printing';

const PATHS: Record<DrivenStatus, Record<ProductionStatus, OrderEvent[]>> = {
  paid: {
    queued: ['enqueue'],
    printing: ['enqueue', 'start_print'],
    qc: ['enqueue', 'start_print', 'print_done'],
  },
  queued: { queued: [], printing: ['start_print'], qc: ['start_print', 'print_done'] },
  printing: { queued: ['print_failed'], printing: [], qc: ['print_done'] },
};

const isDriven = (s: OrderStatus): s is DrivenStatus => s === 'paid' || s === 'queued' || s === 'printing';

/** State-machine events that bring the order in line with its jobs, in order; empty when already there. */
export function progressEvents(status: OrderStatus, jobs: readonly JobSnapshot[]): OrderEvent[] {
  if (!isDriven(status)) return [];
  const target = productionTarget(jobs);
  if (!target) return [];
  return [...PATHS[status][target]];
}
