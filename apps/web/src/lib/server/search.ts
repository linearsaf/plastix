import { EnvError, loadEnv, meilisearchEnv } from '@taktils/env';
import { createMeiliClient, type MeiliClient } from '@taktils/search';

const cache = globalThis as unknown as { taktilsMeili?: MeiliClient | null };

/** Lazy Meilisearch client: returns null if env is not configured (e.g. build time). */
export function getMeiliClient(): MeiliClient | null {
  if (cache.taktilsMeili !== undefined) return cache.taktilsMeili;
  try {
    const env = loadEnv(meilisearchEnv, process.env);
    cache.taktilsMeili = createMeiliClient(env);
  } catch (error) {
    if (error instanceof EnvError) {
      cache.taktilsMeili = null;
      return null;
    }
    throw error;
  }
  return cache.taktilsMeili;
}
