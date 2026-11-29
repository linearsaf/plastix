import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { settingsSchema, updateShopSettings } from '@/lib/server/admin/admin-shop.ts';
import { adminError, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

/** Operating hours, work days, holidays, daily cap, soft launch and its allowlist. */
export async function PATCH(request: Request) {
  const gate = await requireStaffApi({ settings: ['write'] });
  if (!gate.ok) return gate.response;
  const input = settingsSchema.safeParse(await readJson(request));
  if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  try {
    await updateShopSettings(getDb(), gate.session.user.id, input.data);
    return Response.json({ ok: true });
  } catch (error) {
    return adminError(error);
  }
}
