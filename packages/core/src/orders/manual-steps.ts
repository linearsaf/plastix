import type { OrderEvent, OrderStatus } from './state-machine.ts';

export type ManualStep = Extract<OrderEvent, 'cancel' | 'qc_pass' | 'ship' | 'complete'>;

/**
 * Steps staff take by hand in /admin/orders (M9-Q1). Printing is driven by the production
 * queue; cancelling a paid order needs a manual refund record.
 */
const STEPS: Record<OrderStatus, ManualStep[]> = {
  awaiting_payment: ['cancel'],
  paid: ['cancel'],
  queued: ['cancel'],
  printing: [],
  qc: ['qc_pass'],
  packed: ['ship'],
  shipped: ['complete'],
  completed: [],
  cancelled: [],
};

export function manualStepsFor(status: OrderStatus): ManualStep[] {
  return [...STEPS[status]];
}

const AWB = /^[A-Z0-9]{8,20}$/;

/** J&T receipt number as typed on a phone: spaces and dashes dropped, uppercased. Null when unusable. */
export function normalizeAwb(input: string): string | null {
  const awb = input.replace(/[\s-]+/g, '').toUpperCase();
  return AWB.test(awb) ? awb : null;
}
