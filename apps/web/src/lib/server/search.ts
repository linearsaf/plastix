import { EnvError, loadEnv, meilisearchEnv } from '@plastix/env';
import { createMeiliClient, type MeiliClient } from '@plastix/search';

const cache = globalThis as unknown as { plastixMeili?: MeiliClient | null };

/** Lazy Meilisearch client: returns null if env is not configured (e.g. build time). */
export function getMeiliClient(): MeiliClient | null {
  if (cache.plastixMeili !== undefined) return cache.plastixMeili;
  try {
    const env = loadEnv(meilisearchEnv, process.env);
    cache.plastixMeili = createMeiliClient(env);
  } catch (error) {
    if (error instanceof EnvError) {
      cache.plastixMeili = null;
      return null;
    }
    throw error;
  }
  return cache.plastixMeili;
}
