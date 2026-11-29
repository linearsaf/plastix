import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { listProductionQueue } from '@/lib/server/admin/admin-production.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const gate = await requireStaffApi({ production: ['read'] });
  if (!gate.ok) return gate.response;
  return Response.json(await listProductionQueue(getDb()));
}
