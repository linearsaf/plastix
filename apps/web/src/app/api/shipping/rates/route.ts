import { z } from 'zod';
import { getDb, getSession } from '@/lib/auth/server.ts';
import { getCartSnapshot } from '@/lib/server/cart.ts';
import { latestPricingConfig } from '@/lib/server/price.ts';
import { calculateCartParcel, quoteJntRates } from '@/lib/server/shipping.ts';

export const dynamic = 'force-dynamic';

const rateRequestSchema = z.object({
  destinationId: z.string().trim().min(1).max(40),
});

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ reason: 'invalid_request' }, { status: 400 });
  }
  const parsed = rateRequestSchema.safeParse(body);
  if (!parsed.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });

  const db = getDb();
  const [cart, config] = await Promise.all([getCartSnapshot(db, session.user.id), latestPricingConfig(db)]);
  const parcel = calculateCartParcel(cart.items, {
    packagingWeightG: config.packagingWeightG,
    packagingPaddingMm: config.packagingPaddingMm,
  });
  const services = await quoteJntRates(parsed.data.destinationId, parcel.billableWeightGrams);

  return Response.json({ parcel, services });
}
