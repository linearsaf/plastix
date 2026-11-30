import { describe, expect, it } from 'vitest';
import { authEnv, baseEnv, databaseEnv, valkeyEnv } from './schemas.ts';

describe('schemas', () => {
  it('rejects non-postgres DATABASE_URL', () =>
    expect(databaseEnv.safeParse({ DATABASE_URL: 'mysql://u:p@h/db' }).success).toBe(false));
  it('accepts postgres and postgresql DATABASE_URL', () => {
    for (const url of ['postgres://u:k7Hq2vX9pL4m@h:5432/db', 'postgresql://u:k7Hq2vX9pL4m@h:5432/db'])
      expect(databaseEnv.safeParse({ DATABASE_URL: url }).success).toBe(true);
  });
  it('accepts redis and rediss VALKEY_URL', () => {
    for (const url of ['redis://localhost:6379', 'rediss://localhost:6379'])
      expect(valkeyEnv.safeParse({ VALKEY_URL: url }).success).toBe(true);
  });
  const badUrls = ['localhost:3000', 'javascript:alert(1)', 'file:///etc/passwd'];
  const goodUrls = ['http://localhost:3000', 'https://taktils.com'];
  it('rejects non-http(s) APP_URL', () => {
    for (const url of badUrls) expect(baseEnv.safeParse({ APP_URL: url }).success).toBe(false);
  });
  it('accepts http(s) APP_URL', () => {
    for (const url of goodUrls) expect(baseEnv.safeParse({ APP_URL: url }).success).toBe(true);
  });
  const secretValue = '9f'.repeat(32);
  it('rejects non-http(s) BETTER_AUTH_URL', () => {
    for (const url of badUrls)
      expect(authEnv.safeParse({ BETTER_AUTH_SECRET: secretValue, BETTER_AUTH_URL: url }).success).toBe(
        false,
      );
  });
  it('accepts http(s) BETTER_AUTH_URL', () => {
    for (const url of goodUrls)
      expect(authEnv.safeParse({ BETTER_AUTH_SECRET: secretValue, BETTER_AUTH_URL: url }).success).toBe(true);
  });
});
