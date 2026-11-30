import { baseEnv, loadEnv, storageEnv } from '@taktils/env';
import { createStorage, type StorageDriver } from '@taktils/storage';

interface ServerStorage {
  driver: StorageDriver;
  /** HMAC secret of the `fs` driver; null for `s3`, whose URLs the app does not serve. */
  fsSecret: string | null;
}

// One driver per server process, built on first use so `next build` never needs storage env.
const cache = globalThis as unknown as { taktilsStorage?: ServerStorage };

export function getStorage(): ServerStorage {
  if (!cache.taktilsStorage) {
    const env = loadEnv(storageEnv, process.env);
    const { APP_URL } = loadEnv(baseEnv, process.env);
    cache.taktilsStorage = {
      driver: createStorage(env, { appUrl: APP_URL }),
      fsSecret: env.STORAGE_DRIVER === 'fs' ? env.STORAGE_HMAC_SECRET : null,
    };
  }
  return cache.taktilsStorage;
}
