import { z } from 'zod';
import { getDb } from '@/lib/auth/server.ts';
import { requestAccountDeletion } from '@/lib/server/account-data.ts';
import { accountDeps, accountError, accountSession } from '@/lib/server/account-http.ts';
import { readJson } from '@/lib/server/admin/http.ts';
import { getRateLimiter } from '@/lib/server/rate-limit.ts';

export const dynamic = 'force-dynamic';

const body = z.object({ locale: z.enum(['id', 'en']).default('id') });

/** Step 1 of deleting the account: emails a one-time confirmation link. */
export async function POST(request: Request) {
  const session = await accountSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const input = body.safeParse((await readJson(request)) ?? {});
  if (!input.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
  const rate = await getRateLimiter().hit(`rl:account-delete:${session.user.id}`, 3, 3600);
  if (!rate.allowed) return Response.json({ reason: 'rate_limited' }, { status: 429 });
  try {
    await requestAccountDeletion(getDb(), session.user.id, accountDeps(input.data.locale));
    return Response.json({ ok: true });
  } catch (error) {
    return accountError(error);
  }
}
