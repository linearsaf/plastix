import { can } from '@plastix/auth/roles';
import { z } from 'zod';
import { getDb, getSession } from '@/lib/auth/server.ts';
import {
  AdminCatalogNotFoundError,
  archiveCatalogItem,
  CatalogPublishError,
  updateCatalogItem,
  updateCatalogPatchSchema,
} from '@/lib/server/admin-catalog.ts';
import { getMeiliClient } from '@/lib/server/search.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  if (!can(session.user.role, { catalog: ['write'] })) {
    return Response.json({ reason: 'forbidden' }, { status: 403 });
  }

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ reason: 'not_found' }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ reason: 'invalid_request' }, { status: 400 });
  }
  const parsed = updateCatalogPatchSchema.safeParse(body);
  if (!parsed.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });

  try {
    const result = await updateCatalogItem(getDb(), getMeiliClient(), session.user.id, id, parsed.data);
    return Response.json(result);
  } catch (error) {
    if (error instanceof AdminCatalogNotFoundError)
      return Response.json({ reason: 'not_found' }, { status: 404 });
    if (error instanceof CatalogPublishError) {
      return Response.json({ reason: 'publish_gate', problems: error.problems }, { status: 422 });
    }
    throw error;
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  if (!can(session.user.role, { catalog: ['write'] })) {
    return Response.json({ reason: 'forbidden' }, { status: 403 });
  }

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ reason: 'not_found' }, { status: 404 });

  try {
    await archiveCatalogItem(getDb(), getMeiliClient(), session.user.id, id);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof AdminCatalogNotFoundError)
      return Response.json({ reason: 'not_found' }, { status: 404 });
    throw error;
  }
}
