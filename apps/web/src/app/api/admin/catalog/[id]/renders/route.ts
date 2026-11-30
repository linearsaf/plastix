import { z } from 'zod';
import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { isPngBytes, MAX_RENDER_BYTES } from '@/lib/catalog-render.ts';
import { AdminCatalogNotFoundError, appendCatalogRender } from '@/lib/server/admin-catalog.ts';
import { getMeiliClient } from '@/lib/server/search.ts';
import { getStorage } from '@/lib/server/storage.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

/** Stores the PNG a curator rendered in the browser as the catalog item's next photo. */
export async function POST(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ catalog: ['write'] });
  if (!gate.ok) return gate.response;

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ reason: 'not_found' }, { status: 404 });

  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_RENDER_BYTES) {
    return Response.json({ reason: 'invalid_image' }, { status: 400 });
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > MAX_RENDER_BYTES || !isPngBytes(bytes)) {
    return Response.json({ reason: 'invalid_image' }, { status: 400 });
  }

  try {
    const result = await appendCatalogRender(
      getDb(),
      getStorage().driver,
      getMeiliClient(),
      id,
      bytes,
      gate.session.user.id,
    );
    return Response.json(result);
  } catch (error) {
    if (error instanceof AdminCatalogNotFoundError)
      return Response.json({ reason: 'not_found' }, { status: 404 });
    throw error;
  }
}
