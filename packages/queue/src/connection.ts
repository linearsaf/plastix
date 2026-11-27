import type { ConnectionOptions } from 'bullmq';

/** BullMQ connection options from `VALKEY_URL` (`redis://` or `rediss://`). */
export function connectionFromUrl(url: string): ConnectionOptions {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    ...(u.username && { username: decodeURIComponent(u.username) }),
    ...(u.password && { password: decodeURIComponent(u.password) }),
    db: Number(u.pathname.replace('/', '') || 0),
    ...(u.protocol === 'rediss:' && { tls: {} }),
  };
}
