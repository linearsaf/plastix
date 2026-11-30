import type { StorageEnv } from '@taktils/env';
import { FsStorageDriver } from './fs-driver.ts';
import { S3StorageDriver } from './s3-driver.ts';
import type { StorageDriver } from './types.ts';

/** Builds the driver chosen by `loadEnv(storageEnv)`; there is no default driver or secret. */
export function createStorage(env: StorageEnv, options: { appUrl: string }): StorageDriver {
  if (env.STORAGE_DRIVER === 'fs') {
    return new FsStorageDriver({
      rootDir: env.STORAGE_FS_ROOT,
      baseUrl: options.appUrl,
      hmacSecret: env.STORAGE_HMAC_SECRET,
    });
  }
  return new S3StorageDriver({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  });
}
