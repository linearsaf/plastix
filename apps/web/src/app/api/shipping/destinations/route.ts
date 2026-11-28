import { searchShippingDestinations } from '@/lib/server/shipping.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q') ?? '';
  const items = await searchShippingDestinations(q);
  return Response.json({ destinations: items });
}
