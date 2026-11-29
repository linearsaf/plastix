import { z } from 'zod';
import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { setNozzleActive } from '@/lib/server/admin/admin-shop.ts';
import { adminError, isUuid, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

const body = z.object({ isActive: z.boolean() });

/** Switch a quick-swap nozzle profile on or off; the customer 0.4 mm nozzle stays on. */
export async function PATCH(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ printer: ['write'] });
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const input = body.safeParse(await readJson(request));
  if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  try {
    await setNozzleActive(getDb(), gate.session.user.id, id, input.data.isActive);
    return Response.json({ ok: true });
  } catch (error) {
    return adminError(error);
  }
}
