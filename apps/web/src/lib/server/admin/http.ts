import { z } from 'zod';
import { getMailer } from '../mail.ts';
import { type AdminOrderDeps, AdminOrderError } from './admin-orders.ts';
import { ProductionError } from './admin-production.ts';
import { ReviewError } from './admin-reviews.ts';
import { ShopError } from './admin-shop.ts';

/** Order numbers look like `PLX-20261129-A1B2C3`; anything else is a 404 before touching the DB. */
export const isOrderNumber = (s: string) => /^[A-Z0-9-]{4,40}$/.test(s);

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

export const adminDeps = (): AdminOrderDeps => ({
  mailer: getMailer(),
  appUrl: process.env.APP_URL ?? 'http://localhost:3000',
});

/** Maps service errors to JSON; anything unexpected is rethrown for Next.js to log. */
export function adminError(error: unknown): Response {
  if (
    error instanceof AdminOrderError ||
    error instanceof ProductionError ||
    error instanceof ReviewError ||
    error instanceof ShopError
  ) {
    return Response.json({ reason: error.code }, { status: error.status });
  }
  throw error;
}

export const isUuid = (s: string) => z.uuid().safeParse(s).success;
