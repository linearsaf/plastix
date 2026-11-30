import { enqueueSlice } from '@plastix/queue';
import { z } from 'zod';
import { getDb, getSession } from '@/lib/auth/server.ts';
import { getSliceQueue, sliceJobResult } from '@/lib/server/queue.ts';
import { finishRequote, ReorderError, startRequote } from '@/lib/server/reorder.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

const JOB_ID = /^slice-[0-9a-f]{40}$/;

const fail = (error: unknown) => {
  if (error instanceof ReorderError) return Response.json({ reason: error.code }, { status: error.status });
  throw error;
};

/** "Hitung ulang": queues the re-slice once; the client then polls GET with the job id. */
export async function POST(_request: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ reason: 'not_found' }, { status: 404 });
  try {
    const queue = getSliceQueue();
    return Response.json(
      await startRequote(getDb(), session.user.id, id, { enqueue: (data) => enqueueSlice(queue, data) }),
      {
        status: 202,
      },
    );
  } catch (error) {
    return fail(error);
  }
}

export async function GET(request: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const { id } = await params;
  const jobId = new URL(request.url).searchParams.get('jobId') ?? '';
  if (!z.uuid().safeParse(id).success || !JOB_ID.test(jobId)) {
    return Response.json({ reason: 'not_found' }, { status: 404 });
  }
  try {
    return Response.json(
      await finishRequote(getDb(), session.user.id, id, jobId, { jobResult: sliceJobResult }),
    );
  } catch (error) {
    return fail(error);
  }
}
