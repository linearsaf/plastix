import { z } from 'zod';
import { getDb } from '@/lib/auth/server.ts';
import { confirmAccountDeletion } from '@/lib/server/account-data.ts';
import { accountDeps, accountError } from '@/lib/server/account-http.ts';
import { readJson } from '@/lib/server/admin/http.ts';

export const dynamic = 'force-dynamic';

const body = z.object({ token: z.string().max(200), locale: z.enum(['id', 'en']).default('id') });

/**
 * Step 2: the emailed token alone proves the request (the link may open in another browser).
 * Only a POST deletes: link scanners that prefetch the page never trigger it.
 */
export async function POST(request: Request) {
  const input = body.safeParse(await readJson(request));
  if (!input.success) return Response.json({ reason: 'invalid_token' }, { status: 400 });
  try {
    await confirmAccountDeletion(getDb(), input.data.token, accountDeps(input.data.locale));
    return Response.json({ ok: true });
  } catch (error) {
    return accountError(error);
  }
}
