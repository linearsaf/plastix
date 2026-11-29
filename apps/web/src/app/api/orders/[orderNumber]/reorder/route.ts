import { getDb, getSession } from '@/lib/auth/server.ts';
import { isOrderNumber } from '@/lib/server/admin/http.ts';
import { ReorderError, reorderOrder } from '@/lib/server/reorder.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ orderNumber: string }>;
}

/** "Pesan lagi" on a finished order: its lines go back into the customer's cart. */
export async function POST(_request: Request, { params }: Params) {
  const session = await getSession();
  if (!session || session.user.isAnonymous)
    return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const { orderNumber } = await params;
  if (!isOrderNumber(orderNumber)) return Response.json({ reason: 'not_found' }, { status: 404 });
  try {
    return Response.json(await reorderOrder(getDb(), session.user.id, orderNumber));
  } catch (error) {
    if (error instanceof ReorderError) return Response.json({ reason: error.code }, { status: error.status });
    throw error;
  }
}
