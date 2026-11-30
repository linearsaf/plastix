import { ORDER_STATUSES } from '@taktils/core';
import { expect, it } from 'vitest';
import { ADMIN_ORDER_FILTERS } from './admin-order-filters.ts';

it('offers every order status plus active and all, including paid', () => {
  for (const status of ORDER_STATUSES) expect(ADMIN_ORDER_FILTERS).toContain(status);
  expect(ADMIN_ORDER_FILTERS).toContain('paid');
  expect(ADMIN_ORDER_FILTERS[0]).toBe('active');
  expect(ADMIN_ORDER_FILTERS.at(-1)).toBe('all');
});
