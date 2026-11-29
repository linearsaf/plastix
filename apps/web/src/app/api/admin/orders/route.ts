import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { listAdminOrders, listQuerySchema } from '@/lib/server/admin/admin-orders.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const gate = await requireStaffApi({ order: ['read'] });
  if (!gate.ok) return gate.response;
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = listQuerySchema.safeParse(params);
  if (!query.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  return Response.json(await listAdminOrders(getDb(), query.data));
}
