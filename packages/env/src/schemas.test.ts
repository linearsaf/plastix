import { describe, expect, it } from 'vitest';
import { databaseEnv, valkeyEnv } from './schemas.js';

describe('schemas', () => {
  it('rejects non-postgres DATABASE_URL', () =>
    expect(databaseEnv.safeParse({ DATABASE_URL: 'mysql://u:p@h/db' }).success).toBe(false));
  it('accepts postgres and postgresql DATABASE_URL', () => {
    for (const url of ['postgres://u:p@h:5432/db', 'postgresql://u:p@h:5432/db'])
      expect(databaseEnv.safeParse({ DATABASE_URL: url }).success).toBe(true);
  });
  it('accepts redis and rediss VALKEY_URL', () => {
    for (const url of ['redis://localhost:6379', 'rediss://localhost:6379'])
      expect(valkeyEnv.safeParse({ VALKEY_URL: url }).success).toBe(true);
  });
});
