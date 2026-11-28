import { getDb, getSession } from '@/lib/auth/server.ts';
import { deleteUserAddress } from '@/lib/server/shipping.ts';

export const dynamic = 'force-dynamic';

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });

  const { id } = await context.params;
  const deleted = await deleteUserAddress(getDb(), session.user.id, id);
  if (!deleted) return Response.json({ reason: 'not_found' }, { status: 404 });
  return Response.json({ ok: true });
}
