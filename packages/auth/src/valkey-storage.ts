import type { SecondaryStorage } from 'better-auth';
import { Redis } from 'ioredis';

/** Better Auth secondary storage on Valkey (rate limits, short-lived verification data). */
export function createValkeyStorage(url: string): SecondaryStorage & { close(): Promise<void> } {
  const redis = new Redis(url, { lazyConnect: false, maxRetriesPerRequest: 3 });
  return {
    get: (key) => redis.get(key),
    getAndDelete: (key) => redis.getdel(key),
    async increment(key, ttl) {
      if (!Number.isInteger(ttl) || ttl <= 0) throw new TypeError('increment TTL must be a positive integer');
      const results = await redis.multi().incr(key).expire(key, ttl, 'NX').exec();
      return Number(results?.[0]?.[1] ?? 0);
    },
    async set(key, value, ttl) {
      if (ttl) await redis.set(key, value, 'EX', ttl);
      else await redis.set(key, value);
    },
    async delete(key) {
      await redis.del(key);
    },
    async close() {
      await redis.quit();
    },
  };
}
