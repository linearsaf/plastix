import { toNextJsHandler } from 'better-auth/next-js';
import { getAuth } from '@/lib/auth/server.ts';

// Built per request from the cached instance, so the build never loads runtime secrets.
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return toNextJsHandler(getAuth()).GET(request);
}

export async function POST(request: Request) {
  return toNextJsHandler(getAuth()).POST(request);
}
