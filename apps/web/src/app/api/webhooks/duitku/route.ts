import { getDb } from '@/lib/auth/server.ts';
import { processDuitkuWebhook } from '@/lib/server/orders.ts';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return processDuitkuWebhook(getDb(), request);
}
