import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { adjustStock, stockSchema } from '@/lib/server/admin/admin-shop.ts';
import { adminError, isUuid, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

/** Book a spool in or correct stock after weighing (owner and operator). */
export async function POST(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ stock: ['write'] });
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const input = stockSchema.safeParse(await readJson(request));
  if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  try {
    const result = await adjustStock(getDb(), gate.session.user.id, id, input.data);
    return Response.json({ stockGrams: result });
  } catch (error) {
    return adminError(error);
  }
}
