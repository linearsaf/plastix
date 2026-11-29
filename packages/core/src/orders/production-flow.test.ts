import { describe, expect, it } from 'vitest';
import { type JobSnapshot, latestAttempts, productionTarget, progressEvents } from './production-flow.ts';
import { type OrderStatus, transition } from './state-machine.ts';

const job = (orderItemId: string, status: JobSnapshot['status'], attemptNumber = 1): JobSnapshot => ({
  orderItemId,
  status,
  attemptNumber,
});

const apply = (from: OrderStatus, jobs: JobSnapshot[]) =>
  progressEvents(from, jobs).reduce<OrderStatus>((s, e) => transition(s, e).status, from);

describe('latestAttempts', () => {
  it('keeps only the highest attempt per order item', () => {
    const jobs = [job('a', 'FAILED', 1), job('a', 'QUEUED', 2), job('b', 'PRINTING', 1)];
    expect(latestAttempts(jobs)).toEqual([job('a', 'QUEUED', 2), job('b', 'PRINTING', 1)]);
  });
});

describe('productionTarget (M9-Q1)', () => {
  it('has no target without jobs', () => {
    expect(productionTarget([])).toBeNull();
  });

  it('waits in the queue until Saf starts a job by hand', () => {
    expect(productionTarget([job('a', 'QUEUED'), job('b', 'QUEUED')])).toBe('queued');
  });

  it('is printing while any job prints or once part of the order is done', () => {
    expect(productionTarget([job('a', 'PRINTING'), job('b', 'QUEUED')])).toBe('printing');
    expect(productionTarget([job('a', 'COMPLETED'), job('b', 'QUEUED')])).toBe('printing');
  });

  it('reaches QC only when every latest attempt is completed', () => {
    expect(productionTarget([job('a', 'COMPLETED'), job('b', 'COMPLETED')])).toBe('qc');
    expect(productionTarget([job('a', 'FAILED', 1), job('a', 'COMPLETED', 2)])).toBe('qc');
  });

  it('treats a failed attempt that has no retry yet as waiting in the queue', () => {
    expect(productionTarget([job('a', 'FAILED')])).toBe('queued');
  });
});

describe('progressEvents', () => {
  it('enqueues a paid order once its jobs exist, never starting a print by itself', () => {
    expect(progressEvents('paid', [job('a', 'QUEUED')])).toEqual(['enqueue']);
    expect(apply('paid', [job('a', 'QUEUED')])).toBe('queued');
  });

  it('moves to printing when the first job starts', () => {
    expect(progressEvents('queued', [job('a', 'PRINTING'), job('b', 'QUEUED')])).toEqual(['start_print']);
  });

  it('moves to QC when the last job completes', () => {
    expect(progressEvents('printing', [job('a', 'COMPLETED'), job('b', 'COMPLETED')])).toEqual([
      'print_done',
    ]);
  });

  it('walks every step when the order catches up from paid', () => {
    expect(apply('paid', [job('a', 'COMPLETED')])).toBe('qc');
  });

  it('goes back to the queue when the only printing job fails and nothing is done yet', () => {
    const jobs = [job('a', 'FAILED', 1), job('a', 'QUEUED', 2)];
    expect(progressEvents('printing', jobs)).toEqual(['print_failed']);
  });

  it('stays printing when a job fails but another one is printing or done', () => {
    expect(progressEvents('printing', [job('a', 'QUEUED', 2), job('b', 'PRINTING')])).toEqual([]);
    expect(progressEvents('printing', [job('a', 'QUEUED', 2), job('b', 'COMPLETED')])).toEqual([]);
  });

  it('never touches orders outside the production stages', () => {
    for (const status of ['awaiting_payment', 'qc', 'packed', 'shipped', 'completed', 'cancelled'] as const) {
      expect(progressEvents(status, [job('a', 'COMPLETED')])).toEqual([]);
    }
  });

  it('does nothing without jobs', () => {
    expect(progressEvents('paid', [])).toEqual([]);
  });
});
