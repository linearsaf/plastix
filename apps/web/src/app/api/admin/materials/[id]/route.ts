import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { materialPatchSchema, updateMaterial } from '@/lib/server/admin/admin-shop.ts';
import { adminError, isUuid, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

/** Offer or hide a whole material. */
export async function PATCH(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ settings: ['write'] });
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const input = materialPatchSchema.safeParse(await readJson(request));
  if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  try {
    await updateMaterial(getDb(), gate.session.user.id, id, input.data);
    return Response.json({ ok: true });
  } catch (error) {
    return adminError(error);
  }
}
