import { getDb } from '@/lib/auth/server.ts';
import { parseLibraryParams, queryLibrary } from '@/lib/server/library.ts';
import { getMeiliClient } from '@/lib/server/search.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = parseLibraryParams(url.searchParams);
  const result = await queryLibrary(getDb(), getMeiliClient(), params);
  return Response.json(result);
}
