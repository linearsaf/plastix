import { describe, expect, it } from 'vitest';
import { EnvError, loadEnv } from './load-env.ts';
import { authEnv, baseEnv, databaseEnv } from './schemas.ts';

function catchErr(fn: () => unknown): EnvError {
  try {
    fn();
  } catch (e) {
    return e as EnvError;
  }
  throw new Error('expected function to throw');
}

describe('loadEnv', () => {
  it('lists every invalid key in one EnvError', () => {
    const err = catchErr(() => loadEnv(databaseEnv.extend(authEnv.shape), {}));
    expect(err).toBeInstanceOf(EnvError);
    expect(err.issues.map((i) => i.key).sort()).toEqual([
      'BETTER_AUTH_SECRET',
      'BETTER_AUTH_URL',
      'DATABASE_URL',
    ]);
  });
  it('does not leak secret values in the error message', () => {
    const err = catchErr(() =>
      loadEnv(authEnv, {
        BETTER_AUTH_SECRET: 'replace_with_32_byte_random_hex',
        BETTER_AUTH_URL: 'http://localhost:3000',
      }),
    );
    expect(err.message).toContain('BETTER_AUTH_SECRET');
    expect(err.message).not.toContain('replace_with_32_byte_random_hex');
  });
  it('does not leak a value rejected only by the placeholder check', () => {
    const value = 'replace_with_a_long_random_value_0123456789';
    expect(value.length).toBeGreaterThanOrEqual(32);
    const err = catchErr(() =>
      loadEnv(authEnv, { BETTER_AUTH_SECRET: value, BETTER_AUTH_URL: 'http://localhost:3000' }),
    );
    expect(err.message).toContain('BETTER_AUTH_SECRET');
    expect(err.message).not.toContain(value);
  });
  it('defaults NODE_ENV to development', () =>
    expect(loadEnv(baseEnv, { APP_URL: 'http://localhost:3000' }).NODE_ENV).toBe('development'));
});
