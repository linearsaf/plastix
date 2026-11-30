import type { Database } from '@plastix/db';
import type { CatalogSearchDocument, MeiliClient } from '@plastix/search';
import { parseLibraryParams, queryLibrary } from './library.ts';

/** Published catalog items for the home page, most popular first. */
export async function listFeaturedLibrary(
  db: Database,
  client: MeiliClient | null,
  limit = 8,
): Promise<CatalogSearchDocument[]> {
  const query = { ...parseLibraryParams({}), urut: 'populer' as const, halaman: 1, batas: limit };
  const result = await queryLibrary(db, client, query);
  return result.items.slice(0, limit);
}
