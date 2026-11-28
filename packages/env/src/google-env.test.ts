import { describe, expect, it } from 'vitest';
import { loadEnv } from './load-env.ts';
import { googleEnv } from './schemas.ts';

const ID = '123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com';
const SECRET = 'GOCSPX-k7Hq2vX9pL4mN8rTq3wZ5yB1';

describe('googleEnv', () => {
  it('is off when neither value is set', () => {
    expect(loadEnv(googleEnv, {})).toEqual({});
  });

  it('is on with both values', () => {
    expect(loadEnv(googleEnv, { GOOGLE_CLIENT_ID: ID, GOOGLE_CLIENT_SECRET: SECRET })).toEqual({
      GOOGLE_CLIENT_ID: ID,
      GOOGLE_CLIENT_SECRET: SECRET,
    });
  });

  it('rejects half a pair, a malformed client id and a placeholder secret', () => {
    expect(() => loadEnv(googleEnv, { GOOGLE_CLIENT_ID: ID })).toThrow(/GOOGLE_CLIENT_SECRET/);
    expect(() => loadEnv(googleEnv, { GOOGLE_CLIENT_ID: 'abc', GOOGLE_CLIENT_SECRET: SECRET })).toThrow(
      /GOOGLE_CLIENT_ID/,
    );
    expect(() =>
      loadEnv(googleEnv, { GOOGLE_CLIENT_ID: ID, GOOGLE_CLIENT_SECRET: 'replace_with_google_secret' }),
    ).toThrow(/GOOGLE_CLIENT_SECRET/);
  });
});
