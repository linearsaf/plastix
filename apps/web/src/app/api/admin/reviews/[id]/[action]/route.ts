import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import {
  approveReview,
  approveSchema,
  rejectReview,
  rejectSchema,
} from '@/lib/server/admin/admin-reviews.ts';
import { adminDeps, adminError, isUuid, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string; action: string }>;
}

/** Setujui (override price + estimate) or Tolak (reason) a manual review. */
export async function POST(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ review: ['decide'] });
  if (!gate.ok) return gate.response;
  const { id, action } = await params;
  if (!isUuid(id)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const body = await readJson(request);
  const db = getDb();
  const actor = gate.session.user.id;
  try {
    if (action === 'approve') {
      const input = approveSchema.safeParse(body);
      if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
      return Response.json(await approveReview(db, actor, id, input.data, adminDeps()));
    }
    if (action === 'reject') {
      const input = rejectSchema.safeParse(body);
      if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
      await rejectReview(db, actor, id, input.data, adminDeps());
      return Response.json({ ok: true });
    }
    return Response.json({ reason: 'not_found' }, { status: 404 });
  } catch (error) {
    return adminError(error);
  }
}
