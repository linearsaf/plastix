import { z } from 'zod';
import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { applyTimeFactor, ReportError } from '@/lib/server/admin/admin-reports.ts';
import { readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

const body = z.object({ printerId: z.uuid(), factor: z.number() });

/** "Terapkan ke printer" on the calibration report (M9-Q6, owner only). */
export async function POST(request: Request) {
  const gate = await requireStaffApi({ printer: ['write'] });
  if (!gate.ok) return gate.response;
  const input = body.safeParse(await readJson(request));
  if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  try {
    await applyTimeFactor(getDb(), gate.session.user.id, input.data.printerId, input.data.factor);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof ReportError) return Response.json({ reason: error.code }, { status: error.status });
    throw error;
  }
}
