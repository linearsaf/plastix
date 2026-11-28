import { getDb, getSession } from '@/lib/auth/server.ts';
import { getSliceQueue } from '@/lib/server/queue.ts';
import { createQuote } from '@/lib/server/quotes.ts';
import { getRateLimiter } from '@/lib/server/rate-limit.ts';
import { getStorage } from '@/lib/server/storage.ts';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getSession();
  const input: unknown = await request.json().catch(() => null);
  return createQuote(
    {
      db: getDb(),
      storage: getStorage().driver,
      queue: getSliceQueue(),
      limiter: getRateLimiter(),
      session,
    },
    input,
  );
}
