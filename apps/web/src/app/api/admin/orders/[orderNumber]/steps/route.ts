import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { advanceOrder, stepSchema } from '@/lib/server/admin/admin-orders.ts';
import { adminDeps, adminError, isOrderNumber, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ orderNumber: string }>;
}

/** QC → Dikemas → Dikirim (resi) → Selesai. */
export async function POST(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ order: ['update'] });
  if (!gate.ok) return gate.response;
  const { orderNumber } = await params;
  if (!isOrderNumber(orderNumber)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const body = stepSchema.safeParse(await readJson(request));
  if (!body.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  try {
    const status = await advanceOrder(getDb(), gate.session.user.id, orderNumber, body.data, adminDeps());
    return Response.json({ status });
  } catch (error) {
    return adminError(error);
  }
}
