import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EnvError, loadEnv } from './load-env.ts';
import { databaseEnv, meilisearchEnv, valkeyEnv } from './schemas.ts';
import { secret } from './secret.ts';

const issuesOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof EnvError) return e;
  }
  throw new Error('expected an EnvError');
};

describe('DATABASE_URL password guard', () => {
  const url = (password: string) => `postgres://plastix:${password}@localhost:5432/plastix`;

  it('accepts a random password', () => {
    expect(loadEnv(databaseEnv, { DATABASE_URL: url('k7Hq2vX9pL4mN8rT') }).DATABASE_URL).toBe(
      url('k7Hq2vX9pL4mN8rT'),
    );
  });

  it('rejects a missing, short or placeholder password without echoing it', () => {
    for (const bad of [
      'postgres://plastix@localhost:5432/plastix',
      url('short'),
      url('replace_with_postgres_password'),
    ]) {
      const err = issuesOf(() => loadEnv(databaseEnv, { DATABASE_URL: bad }));
      expect(err.issues.map((i) => i.key)).toEqual(['DATABASE_URL']);
      expect(err.message).not.toContain('replace_with');
    }
  });

  it('rejects the DATABASE_URL copied unchanged from .env.example', () => {
    const example = parseEnv(readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8'));
    expect(() => loadEnv(databaseEnv, example)).toThrow(/DATABASE_URL/);
  });
});

describe('EnvError message', () => {
  it('prints one line per key even when several checks fail', () => {
    const err = issuesOf(() => loadEnv(z.object({ S: secret() }), { S: 'xxxx' }));
    expect(err.issues).toHaveLength(2);
    expect(err.message).toBe(
      'Konfigurasi env tidak valid:\n- S: must be at least 32 characters; must not be a placeholder value',
    );
  });

  it('labels a schema-level issue as (root)', () => {
    const err = issuesOf(() =>
      loadEnv(
        z.object({}).refine(() => false, 'bad combination'),
        {},
      ),
    );
    expect(err.message).toBe('Konfigurasi env tidak valid:\n- (root): bad combination');
  });
});

describe('service URLs', () => {
  it('rejects a non-redis VALKEY_URL', () => {
    expect(valkeyEnv.safeParse({ VALKEY_URL: 'http://localhost:6379' }).success).toBe(false);
  });

  it('rejects a short or placeholder Meilisearch key and a non-http URL', () => {
    const ok = { MEILISEARCH_URL: 'http://localhost:7700', MEILISEARCH_MASTER_KEY: 'k7Hq2vX9pL4mN8rT' };
    expect(meilisearchEnv.safeParse(ok).success).toBe(true);
    expect(meilisearchEnv.safeParse({ ...ok, MEILISEARCH_MASTER_KEY: 'short' }).success).toBe(false);
    expect(meilisearchEnv.safeParse({ ...ok, MEILISEARCH_MASTER_KEY: 'change_me_change_me' }).success).toBe(
      false,
    );
    expect(meilisearchEnv.safeParse({ ...ok, MEILISEARCH_URL: 'redis://localhost:7700' }).success).toBe(
      false,
    );
  });
});
