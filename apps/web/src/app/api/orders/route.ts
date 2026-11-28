import { getDb, getSession } from '@/lib/auth/server.ts';
import { listCustomerOrders } from '@/lib/server/orders.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const orders = await listCustomerOrders(getDb(), session.user.id);
  return Response.json({ orders });
}
