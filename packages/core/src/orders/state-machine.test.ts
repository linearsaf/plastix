import { describe, expect, it } from 'vitest';
import { IllegalTransitionError, type ORDER_STATUSES, transition } from './state-machine.ts';

describe('order state machine (PRD §8)', () => {
  it('walks the happy path in order', () => {
    const path = ['pay', 'enqueue', 'start_print', 'print_done', 'qc_pass', 'ship', 'complete'] as const;
    let status: (typeof ORDER_STATUSES)[number] = 'awaiting_payment';
    const seen = [status];
    for (const event of path) {
      status = transition(status, event).status;
      seen.push(status);
    }
    expect(seen).toEqual([
      'awaiting_payment',
      'paid',
      'queued',
      'printing',
      'qc',
      'packed',
      'shipped',
      'completed',
    ]);
  });

  it('enqueues a paid order and sends a failed print back to the queue at no charge', () => {
    expect(transition('paid', 'enqueue').status).toBe('queued');
    expect(transition('queued', 'start_print').status).toBe('printing');
    expect(transition('printing', 'print_failed')).toEqual({ status: 'queued', refundRequired: false });
  });

  it('expires an unpaid order after the payment window', () => {
    expect(transition('awaiting_payment', 'expire')).toEqual({ status: 'cancelled', refundRequired: false });
  });

  it('allows cancellation only in the first three statuses, flagging refunds once paid', () => {
    expect(transition('awaiting_payment', 'cancel')).toEqual({ status: 'cancelled', refundRequired: false });
    expect(transition('paid', 'cancel')).toEqual({ status: 'cancelled', refundRequired: true });
    expect(transition('queued', 'cancel')).toEqual({ status: 'cancelled', refundRequired: true });
    for (const late of ['printing', 'qc', 'packed', 'shipped', 'completed'] as const) {
      expect(() => transition(late, 'cancel')).toThrow(IllegalTransitionError);
    }
  });

  it('rejects illegal transitions with a typed error naming both sides', () => {
    expect(() => transition('awaiting_payment', 'ship')).toThrow(/awaiting_payment.*ship/);
    expect(() => transition('completed', 'pay')).toThrow(IllegalTransitionError);
    expect(() => transition('cancelled', 'pay')).toThrow(IllegalTransitionError);
  });
});
