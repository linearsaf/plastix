import { loadEnv, valkeyEnv } from '@taktils/env';
import { Redis } from 'ioredis';

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the current window resets. */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  /** Counts one hit on `key` in a fixed window of `windowSeconds`; allowed while the count ≤ `limit`. */
  hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
}

export function createValkeyRateLimiter(redis: Redis): RateLimiter {
  return {
    async hit(key, limit, windowSeconds) {
      const results = await redis.multi().incr(key).expire(key, windowSeconds, 'NX').ttl(key).exec();
      const count = Number(results?.[0]?.[1] ?? 0);
      const ttl = Number(results?.[2]?.[1] ?? windowSeconds);
      return { allowed: count <= limit, retryAfterSeconds: ttl > 0 ? ttl : windowSeconds };
    },
  };
}

// One client per server process, built on first use so `next build` never needs VALKEY_URL.
const cache = globalThis as unknown as { taktilsRateLimiter?: RateLimiter };

export function getRateLimiter(): RateLimiter {
  cache.taktilsRateLimiter ??= createValkeyRateLimiter(
    new Redis(loadEnv(valkeyEnv, process.env).VALKEY_URL, { maxRetriesPerRequest: 3 }),
  );
  return cache.taktilsRateLimiter;
}

/** First `x-forwarded-for` entry (set by the reverse proxy), else `x-real-ip`, else `'unknown'`. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip')?.trim() || 'unknown';
}
