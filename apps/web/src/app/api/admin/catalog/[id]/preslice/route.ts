import { can } from '@taktils/auth/roles';
import { z } from 'zod';
import { getDb, getSession } from '@/lib/auth/server.ts';
import { AdminCatalogNotFoundError, triggerCatalogPreslice } from '@/lib/server/admin-catalog.ts';
import { getSliceQueue } from '@/lib/server/queue.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

export async function POST(_request: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  if (!can(session.user.role, { catalog: ['write'] })) {
    return Response.json({ reason: 'forbidden' }, { status: 403 });
  }

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ reason: 'not_found' }, { status: 404 });

  try {
    return Response.json(await triggerCatalogPreslice(getDb(), getSliceQueue(), session.user.id, id));
  } catch (error) {
    if (error instanceof AdminCatalogNotFoundError)
      return Response.json({ reason: 'not_found' }, { status: 404 });
    throw error;
  }
}
