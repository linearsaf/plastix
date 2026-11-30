import type { FunnelStage } from '@taktils/core';
import { type Database, funnelEvents } from '@taktils/db';

const BOT =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|headless|lighthouse|curl|wget|python|httpclient|axios|node-fetch/i;

/** Visits from crawlers and link previews would swamp a small shop's funnel. */
export const isLikelyBot = (userAgent: string): boolean => userAgent.trim() === '' || BOT.test(userAgent);

/**
 * First-party funnel event (Q26, M9-Q7). Best effort: a failed insert is logged, never allowed to
 * break the upload, quote or visit that produced it.
 */
export async function recordFunnelEvent(
  db: Database,
  event: FunnelStage,
  ids: { sessionId: string; userId?: string | null; refId?: string | null },
): Promise<void> {
  try {
    await db.insert(funnelEvents).values({
      event,
      sessionId: ids.sessionId,
      userId: ids.userId ?? null,
      refId: ids.refId ?? null,
    });
  } catch (err) {
    console.warn(`[funnel] ${event} not recorded:`, err instanceof Error ? err.message : err);
  }
}
