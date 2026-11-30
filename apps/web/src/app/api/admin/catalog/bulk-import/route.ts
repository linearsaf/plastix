import { can } from '@taktils/auth/roles';
import { getDb, getSession } from '@/lib/auth/server.ts';
import { AdminCatalogInputError, bulkImportCatalogZip } from '@/lib/server/admin-catalog.ts';
import { getSliceQueue } from '@/lib/server/queue.ts';
import { getStorage } from '@/lib/server/storage.ts';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  if (!can(session.user.role, { catalog: ['write'] })) {
    return Response.json({ reason: 'forbidden' }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return Response.json(
      { reason: 'invalid_request', message: 'Pilih file ZIP untuk bulk import.' },
      { status: 400 },
    );
  }

  try {
    const result = await bulkImportCatalogZip(
      getDb(),
      getStorage().driver,
      getSliceQueue(),
      session.user.id,
      new Uint8Array(await file.arrayBuffer()),
    );
    return Response.json(result);
  } catch (error) {
    if (error instanceof AdminCatalogInputError) {
      return Response.json({ reason: 'invalid_request', message: error.message }, { status: 400 });
    }
    throw error;
  }
}
