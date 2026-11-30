import type { Database } from '@taktils/db';
import type { CatalogSearchDocument, MeiliClient } from '@taktils/search';
import { unstable_cache } from 'next/cache';
import { getDb } from '@/lib/auth/server.ts';
import { parseLibraryParams, queryLibrary } from './library.ts';
import { getMeiliClient } from './search.ts';

export interface FeaturedLibraryResult {
  items: CatalogSearchDocument[];
  /** Pricing is not configured yet: cards must say the prices are provisional. */
  provisional: boolean;
}

/** Published catalog items for the home page, most popular first. */
export async function listFeaturedLibrary(
  db: Database,
  client: MeiliClient | null,
  limit = 8,
): Promise<FeaturedLibraryResult> {
  const query = { ...parseLibraryParams({}), urut: 'populer' as const, halaman: 1, batas: limit };
  const result = await queryLibrary(db, client, query);
  return { items: result.items.slice(0, limit), provisional: result.provisional };
}

/** Cached for the home page; `revalidateCatalog()` (tag `catalog`) refreshes it. */
export const getCachedFeaturedLibrary = unstable_cache(
  async (): Promise<FeaturedLibraryResult> => listFeaturedLibrary(getDb(), getMeiliClient()),
  ['featured-library'],
  { tags: ['catalog'], revalidate: 300 },
);
