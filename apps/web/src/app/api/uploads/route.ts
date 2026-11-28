import { getDb, getSession } from '@/lib/auth/server.ts';
import { clientIp, getRateLimiter } from '@/lib/server/rate-limit.ts';
import { getStorage } from '@/lib/server/storage.ts';
import { createUpload } from '@/lib/server/uploads.ts';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getSession();
  const input: unknown = await request.json().catch(() => null);
  return createUpload(
    {
      db: getDb(),
      storage: getStorage().driver,
      limiter: getRateLimiter(),
      session,
      clientIp: clientIp(request.headers),
    },
    input,
  );
}
