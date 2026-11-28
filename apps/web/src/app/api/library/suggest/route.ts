import { getDb } from '@/lib/auth/server.ts';
import { parseLibraryParams, queryLibrary } from '@/lib/server/library.ts';
import { getMeiliClient } from '@/lib/server/search.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get('q')?.trim() ?? '';
  if (q.length < 2) return Response.json({ hits: [] });

  const params = parseLibraryParams(new URLSearchParams({ q, urut: 'relevansi', batas: '6' }));
  const result = await queryLibrary(getDb(), getMeiliClient(), params);
  return Response.json({
    hits: result.items.map((item) => ({
      id: item.id,
      slug: item.slug,
      title: item.title,
      titleEn: item.titleEn,
      minPriceIdr: item.minPriceIdr,
      categoryNames: item.categoryNames,
      thumbnailKey: item.thumbnailKey,
    })),
  });
}
