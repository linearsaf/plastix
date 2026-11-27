import type { StorageDriver } from './types.ts';

export type UploadCheck =
  | { ok: true; sizeBytes: number }
  | { ok: false; reason: 'missing' }
  | { ok: false; reason: 'empty' | 'too_large'; sizeBytes: number };

/**
 * Checks an uploaded object before any job uses it. A presigned PUT does not limit the body size,
 * so the real size is read back (HeadObject / stat); an empty or oversized object is deleted.
 */
export async function verifyUploadSize(driver: StorageDriver, key: string, maxBytes: number): Promise<UploadCheck> {
  const head = await driver.headObject(key);
  if (!head.exists) return { ok: false, reason: 'missing' };
  if (head.sizeBytes > 0 && head.sizeBytes <= maxBytes) return { ok: true, sizeBytes: head.sizeBytes };
  await driver.deleteObject(key);
  return { ok: false, reason: head.sizeBytes === 0 ? 'empty' : 'too_large', sizeBytes: head.sizeBytes };
}
