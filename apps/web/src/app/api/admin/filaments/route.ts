import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { createFilament, createFilamentSchema } from '@/lib/server/admin/admin-shop.ts';
import { adminError, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

/** Add a colour to a material; it appears to customers once stock is booked in. */
export async function POST(request: Request) {
  const gate = await requireStaffApi({ settings: ['write'] });
  if (!gate.ok) return gate.response;
  const input = createFilamentSchema.safeParse(await readJson(request));
  if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  try {
    return Response.json(await createFilament(getDb(), gate.session.user.id, input.data), { status: 201 });
  } catch (error) {
    return adminError(error);
  }
}
