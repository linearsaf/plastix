import { ORDER_STATUSES } from '@taktils/core';

/** Filter chips on /admin/orders: every order status plus the "active" and "all" views. */
export const ADMIN_ORDER_FILTERS = ['active', ...ORDER_STATUSES, 'all'] as const;
export type AdminOrderFilter = (typeof ADMIN_ORDER_FILTERS)[number];
