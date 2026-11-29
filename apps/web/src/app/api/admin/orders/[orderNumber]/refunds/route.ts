import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { recordRefund, refundSchema } from '@/lib/server/admin/admin-orders.ts';
import { adminDeps, adminError, isOrderNumber, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ orderNumber: string }>;
}

/** Records a manual bank-transfer refund (owner only, PRD §9). */
export async function POST(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ refund: ['write'] });
  if (!gate.ok) return gate.response;
  const { orderNumber } = await params;
  if (!isOrderNumber(orderNumber)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const body = refundSchema.safeParse(await readJson(request));
  if (!body.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  try {
    return Response.json(
      await recordRefund(getDb(), gate.session.user.id, orderNumber, body.data, adminDeps()),
    );
  } catch (error) {
    return adminError(error);
  }
}
