import { enqueueSlice, sliceOutcome } from '@plastix/queue';
import { z } from 'zod';
import { getDb, getSession } from '@/lib/auth/server.ts';
import { getSliceQueue } from '@/lib/server/queue.ts';
import { finishRequote, ReorderError, type RequoteJob, startRequote } from '@/lib/server/reorder.ts';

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

/** Reads the job without touching it: enqueueSlice would restart a finished job, polling must not. */
async function jobResult(jobId: string): Promise<RequoteJob> {
  const job = await getSliceQueue().getJob(jobId);
  if (!job) return { state: 'failed' };
  const state = await job.getState();
  if (state === 'failed') return { state: 'failed' };
  if (state !== 'completed') return { state: 'pending' };
  const outcome = sliceOutcome.safeParse(job.returnvalue);
  if (!outcome.success) return { state: 'pending' };
  const sliceable = outcome.data.status === 'PASS' || outcome.data.status === 'WARN';
  return {
    state: 'done',
    modelFileId: job.data.modelFileId,
    sliceResultId: sliceable ? (outcome.data.sliceResultIds[0] ?? null) : null,
  };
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
    return Response.json(await finishRequote(getDb(), session.user.id, id, jobId, { jobResult }));
  } catch (error) {
    return fail(error);
  }
}
