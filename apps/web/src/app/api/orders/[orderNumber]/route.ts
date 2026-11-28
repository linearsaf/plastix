import { getDb, getSession } from '@/lib/auth/server.ts';
import { getCustomerOrder } from '@/lib/server/orders.ts';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ orderNumber: string }> }) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const { orderNumber } = await context.params;
  const order = await getCustomerOrder(getDb(), session.user.id, orderNumber);
  if (!order) return Response.json({ reason: 'not_found' }, { status: 404 });
  return Response.json({ order });
}
