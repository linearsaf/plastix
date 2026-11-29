import { filaments } from '@plastix/db';
import { and, eq, sql } from 'drizzle-orm';

/**
 * Colours a customer may pick (M9-Q3): active, with stock left after paid orders' reservations.
 * Mirrors `isFilamentAvailable` in `@plastix/core` as a SQL condition.
 */
export const filamentOffered = () =>
  and(eq(filaments.isActive, true), sql`${filaments.stockGrams} - ${filaments.reservedGrams} > 0`);
