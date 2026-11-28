import { getDb, getSession } from '@/lib/auth/server.ts';
import { getSliceQueue, getSliceQueueEvents } from '@/lib/server/queue.ts';
import { streamQuote } from '@/lib/server/quotes.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const [{ jobId }, session] = await Promise.all([params, getSession()]);
  return streamQuote(
    { db: getDb(), queue: getSliceQueue(), events: getSliceQueueEvents(), session },
    jobId,
    request,
  );
}
