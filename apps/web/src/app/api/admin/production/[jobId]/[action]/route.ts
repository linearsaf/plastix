import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import {
  completeJob,
  completeSchema,
  failJob,
  failSchema,
  startJob,
  startSchema,
} from '@/lib/server/admin/admin-production.ts';
import { adminError, isUuid, readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ jobId: string; action: string }>;
}

/** Mulai cetak / Selesai / Gagal for one production job. */
export async function POST(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ production: ['update'] });
  if (!gate.ok) return gate.response;
  const { jobId, action } = await params;
  if (!isUuid(jobId)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const body = await readJson(request);
  const db = getDb();
  const actor = gate.session.user.id;
  try {
    if (action === 'start') {
      const input = startSchema.safeParse(body ?? {});
      if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
      return Response.json(await startJob(db, actor, jobId, input.data));
    }
    if (action === 'complete') {
      const input = completeSchema.safeParse(body);
      if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
      return Response.json(await completeJob(db, actor, jobId, input.data));
    }
    if (action === 'fail') {
      const input = failSchema.safeParse(body);
      if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
      return Response.json(await failJob(db, actor, jobId, input.data));
    }
    return Response.json({ reason: 'not_found' }, { status: 404 });
  } catch (error) {
    return adminError(error);
  }
}
