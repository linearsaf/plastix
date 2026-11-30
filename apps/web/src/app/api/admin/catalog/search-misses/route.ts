import { can } from '@taktils/auth/roles';
import { getDb, getSession } from '@/lib/auth/server.ts';
import { listSearchMisses } from '@/lib/server/admin-catalog.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  if (!can(session.user.role, { catalog: ['read'] })) {
    return Response.json({ reason: 'forbidden' }, { status: 403 });
  }
  return Response.json({ misses: await listSearchMisses(getDb()) });
}
