import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { getAdminOrder } from '@/lib/server/admin/admin-orders.ts';
import { isOrderNumber } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ orderNumber: string }>;
}

export async function GET(_request: Request, { params }: Params) {
  const gate = await requireStaffApi({ order: ['read'] });
  if (!gate.ok) return gate.response;
  const { orderNumber } = await params;
  if (!isOrderNumber(orderNumber)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const detail = await getAdminOrder(getDb(), orderNumber);
  if (!detail) return Response.json({ reason: 'not_found' }, { status: 404 });
  return Response.json(detail);
}
