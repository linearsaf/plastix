import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { refreshTracking } from '@/lib/server/admin/admin-orders.ts';
import { adminError, isOrderNumber } from '@/lib/server/admin/http.ts';
import { triggerTrackingNow } from '@/lib/server/queue.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ orderNumber: string }>;
}

/** "Perbarui": queues a J&T tracking re-check for one shipped order (throttled to once per 10 minutes). */
export async function POST(_request: Request, { params }: Params) {
  const gate = await requireStaffApi({ order: ['update'] });
  if (!gate.ok) return gate.response;
  const { orderNumber } = await params;
  if (!isOrderNumber(orderNumber)) return Response.json({ reason: 'not_found' }, { status: 404 });
  try {
    await refreshTracking(getDb(), gate.session.user.id, orderNumber, { trigger: triggerTrackingNow });
    return Response.json({ queued: true }, { status: 202 });
  } catch (error) {
    return adminError(error);
  }
}
