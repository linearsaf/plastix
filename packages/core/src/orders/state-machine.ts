/** Order lifecycle, PRD §8. "Needs review" lives on upload items before an order exists. */
export const ORDER_STATUSES = [
  'awaiting_payment',
  'paid',
  'queued',
  'printing',
  'qc',
  'packed',
  'shipped',
  'completed',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_EVENTS = [
  'pay',
  'expire',
  'cancel',
  'enqueue',
  'start_print',
  'print_failed',
  'print_done',
  'qc_pass',
  'ship',
  'complete',
] as const;
export type OrderEvent = (typeof ORDER_EVENTS)[number];

export type TransitionResult = { status: OrderStatus; refundRequired: boolean };

export class IllegalTransitionError extends Error {
  readonly from: OrderStatus;
  readonly event: OrderEvent;
  constructor(from: OrderStatus, event: OrderEvent) {
    super(`Illegal order transition: ${from} --${event}-->`);
    this.name = 'IllegalTransitionError';
    this.from = from;
    this.event = event;
  }
}

const TABLE: Partial<Record<OrderStatus, Partial<Record<OrderEvent, OrderStatus>>>> = {
  awaiting_payment: { pay: 'paid', expire: 'cancelled', cancel: 'cancelled' },
  paid: { enqueue: 'queued', cancel: 'cancelled' },
  queued: { start_print: 'printing', cancel: 'cancelled' },
  // A failed print goes back to the queue at no extra cost to the customer.
  printing: { print_done: 'qc', print_failed: 'queued' },
  qc: { qc_pass: 'packed' },
  packed: { ship: 'shipped' },
  shipped: { complete: 'completed' },
};

/** Cancelling after payment means the owner must record a manual refund (Q17). */
export function transition(from: OrderStatus, event: OrderEvent): TransitionResult {
  const to = TABLE[from]?.[event];
  if (!to) throw new IllegalTransitionError(from, event);
  return { status: to, refundRequired: to === 'cancelled' && from !== 'awaiting_payment' };
}
