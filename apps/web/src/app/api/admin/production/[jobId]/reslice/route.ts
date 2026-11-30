import { enqueueSlice } from '@taktils/queue';
import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { finishJobReslice, startJobReslice } from '@/lib/server/admin/admin-reslice.ts';
import { adminError, isUuid } from '@/lib/server/admin/http.ts';
import { getSliceQueue, sliceJobResult } from '@/lib/server/queue.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ jobId: string }>;
}

const SLICE_JOB_ID = /^slice-[0-9a-f]{40}$/;

/** "Slice ulang": queues the re-slice once; the board then polls GET with the slice job id. */
export async function POST(_request: Request, { params }: Params) {
  const gate = await requireStaffApi({ production: ['update'] });
  if (!gate.ok) return gate.response;
  const { jobId } = await params;
  if (!isUuid(jobId)) return Response.json({ reason: 'not_found' }, { status: 404 });
  try {
    const queue = getSliceQueue();
    const result = await startJobReslice(getDb(), gate.session.user.id, jobId, {
      enqueue: (data) => enqueueSlice(queue, data),
    });
    return Response.json(result, { status: 202 });
  } catch (error) {
    return adminError(error);
  }
}

export async function GET(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ production: ['update'] });
  if (!gate.ok) return gate.response;
  const { jobId } = await params;
  const sliceJobId = new URL(request.url).searchParams.get('sliceJobId') ?? '';
  if (!isUuid(jobId) || !SLICE_JOB_ID.test(sliceJobId)) {
    return Response.json({ reason: 'not_found' }, { status: 404 });
  }
  try {
    return Response.json(
      await finishJobReslice(getDb(), gate.session.user.id, jobId, sliceJobId, { jobResult: sliceJobResult }),
    );
  } catch (error) {
    return adminError(error);
  }
}
