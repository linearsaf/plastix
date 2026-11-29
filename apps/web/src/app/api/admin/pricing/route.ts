import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { createPricingVersion, pricingSchema } from '@/lib/server/admin/admin-shop.ts';
import { adminError, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

/** Save the pricing parameters as a new revision (owner only, PRD §6). */
export async function POST(request: Request) {
  const gate = await requireStaffApi({ pricing: ['write'] });
  if (!gate.ok) return gate.response;
  const input = pricingSchema.safeParse(await readJson(request));
  if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  try {
    const row = await createPricingVersion(getDb(), gate.session.user.id, input.data);
    return Response.json({ id: row.id }, { status: 201 });
  } catch (error) {
    return adminError(error);
  }
}
