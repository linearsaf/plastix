import { getDb, getSession } from '@/lib/auth/server.ts';
import { getSliceQueue } from '@/lib/server/queue.ts';
import { getQuote } from '@/lib/server/quotes.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const [{ jobId }, session] = await Promise.all([params, getSession()]);
  return getQuote({ db: getDb(), queue: getSliceQueue(), session }, jobId, request.url);
}
