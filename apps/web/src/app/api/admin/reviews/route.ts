import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { listReviews } from '@/lib/server/admin/admin-reviews.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const gate = await requireStaffApi({ review: ['read'] });
  if (!gate.ok) return gate.response;
  return Response.json(await listReviews(getDb()));
}
