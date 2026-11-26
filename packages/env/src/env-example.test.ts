import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { EnvError, loadEnv } from './load-env.ts';
import { authEnv, meilisearchEnv } from './schemas.ts';

describe('.env.example contract', () => {
  it('is rejected for its placeholder secrets without leaking them', () => {
    const parsed = parseEnv(readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8'));
    let err: unknown;
    try {
      loadEnv(meilisearchEnv.extend(authEnv.shape), parsed);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(EnvError);
    const { issues, message } = err as EnvError;
    const keys = issues.map((i) => i.key);
    expect(keys).toContain('MEILISEARCH_MASTER_KEY');
    expect(keys).toContain('BETTER_AUTH_SECRET');
    expect(message).not.toContain(parsed.MEILISEARCH_MASTER_KEY);
    expect(message).not.toContain(parsed.BETTER_AUTH_SECRET);
  });
});
