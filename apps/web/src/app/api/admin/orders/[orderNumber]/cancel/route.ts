import { can } from '@taktils/auth/roles';
import { orders } from '@taktils/db';
import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { cancelOrder, cancelSchema } from '@/lib/server/admin/admin-orders.ts';
import { adminDeps, adminError, isOrderNumber, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ orderNumber: string }>;
}

/** Operators cancel unpaid orders; cancelling a paid order means money goes back, so owner only. */
export async function POST(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ order: ['update'] });
  if (!gate.ok) return gate.response;
  const { orderNumber } = await params;
  if (!isOrderNumber(orderNumber)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const body = cancelSchema.safeParse(await readJson(request));
  if (!body.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });

  const db = getDb();
  const [order] = await db
    .select({ paidAt: orders.paidAt })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) return Response.json({ reason: 'not_found' }, { status: 404 });
  if (order.paidAt && !can(gate.session.user.role, { refund: ['write'] })) {
    return Response.json({ reason: 'forbidden' }, { status: 403 });
  }

  try {
    return Response.json(await cancelOrder(db, gate.session.user.id, orderNumber, body.data, adminDeps()));
  } catch (error) {
    return adminError(error);
  }
}
