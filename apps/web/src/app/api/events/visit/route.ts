import { z } from 'zod';
import { getDb } from '@/lib/auth/server.ts';
import { isLikelyBot, recordFunnelEvent } from '@/lib/server/funnel.ts';
import { clientIp, getRateLimiter } from '@/lib/server/rate-limit.ts';

export const dynamic = 'force-dynamic';

const body = z.object({ sid: z.uuid() });

/**
 * First stage of the funnel (M9-Q7): one beacon per browser session, sent by `VisitBeacon`. The id
 * is random and lives in sessionStorage only; no cookie, no third party.
 */
export async function POST(request: Request) {
  if (isLikelyBot(request.headers.get('user-agent') ?? '')) return new Response(null, { status: 204 });
  // sendBeacon posts text/plain so the browser never needs a preflight.
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const rate = await getRateLimiter().hit(`rl:visit:ip:${clientIp(request.headers)}`, 60, 3600);
  if (!rate.allowed) return new Response(null, { status: 204 });
  await recordFunnelEvent(getDb(), 'visit', { sessionId: parsed.data.sid });
  return new Response(null, { status: 204 });
}
