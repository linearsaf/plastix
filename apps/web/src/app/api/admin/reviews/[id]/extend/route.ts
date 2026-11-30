import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { extendReview } from '@/lib/server/admin/admin-reviews.ts';
import { adminDeps, adminError, isUuid } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

/** Perpanjang: a fresh validity window for an expired approved price, price unchanged. */
export async function POST(_request: Request, { params }: Params) {
  const gate = await requireStaffApi({ review: ['decide'] });
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ reason: 'not_found' }, { status: 404 });
  try {
    return Response.json(await extendReview(getDb(), gate.session.user.id, id, adminDeps()));
  } catch (error) {
    return adminError(error);
  }
}
