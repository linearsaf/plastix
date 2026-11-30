import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EnvError, loadEnv } from './load-env.ts';
import { storageEnv } from './schemas.ts';

const ROOT = resolve('storage');
const HMAC = 'a3f9c1d27e8b4a60b5d2e9f17c3a8b04';
const R2_SECRET = '9d1e7f3a2c6b8e0f4a5d7c9b1e3f5a7c9d1e3f5a7b9c1d3e5f7a9b1c3d5e7f9a';

describe('storageEnv', () => {
  it('accepts the fs driver with a root and an HMAC secret', () => {
    const env = loadEnv(storageEnv, {
      STORAGE_DRIVER: 'fs',
      STORAGE_FS_ROOT: ROOT,
      STORAGE_HMAC_SECRET: HMAC,
    });
    expect(env).toEqual({ STORAGE_DRIVER: 'fs', STORAGE_FS_ROOT: ROOT, STORAGE_HMAC_SECRET: HMAC });
  });

  it('accepts the s3 driver for Cloudflare R2 with region auto', () => {
    const env = loadEnv(storageEnv, {
      STORAGE_DRIVER: 's3',
      S3_ENDPOINT: 'https://abc123.r2.cloudflarestorage.com',
      S3_BUCKET: 'taktils-prod',
      S3_ACCESS_KEY_ID: 'b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6',
      S3_SECRET_ACCESS_KEY: R2_SECRET,
    });
    expect(env.STORAGE_DRIVER).toBe('s3');
    if (env.STORAGE_DRIVER === 's3') expect(env.S3_REGION).toBe('auto');
  });

  it('rejects a relative fs root', () => {
    expect(() =>
      loadEnv(storageEnv, { STORAGE_DRIVER: 'fs', STORAGE_FS_ROOT: './storage', STORAGE_HMAC_SECRET: HMAC }),
    ).toThrow(/STORAGE_FS_ROOT/);
  });

  it('has no default driver: a missing STORAGE_DRIVER is an error', () => {
    expect(() => loadEnv(storageEnv, { STORAGE_FS_ROOT: ROOT, STORAGE_HMAC_SECRET: HMAC })).toThrow(EnvError);
  });

  it('rejects a placeholder HMAC secret and a plain-http S3 endpoint', () => {
    expect(() =>
      loadEnv(storageEnv, {
        STORAGE_DRIVER: 'fs',
        STORAGE_FS_ROOT: ROOT,
        STORAGE_HMAC_SECRET: 'replace_with_storage_hmac_secret_value',
      }),
    ).toThrow(/STORAGE_HMAC_SECRET/);
    expect(() =>
      loadEnv(storageEnv, {
        STORAGE_DRIVER: 's3',
        S3_ENDPOINT: 'http://abc123.r2.cloudflarestorage.com',
        S3_BUCKET: 'taktils-prod',
        S3_ACCESS_KEY_ID: 'b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6',
        S3_SECRET_ACCESS_KEY: R2_SECRET,
      }),
    ).toThrow(/S3_ENDPOINT/);
  });
});
