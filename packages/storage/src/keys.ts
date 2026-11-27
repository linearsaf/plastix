import { randomBytes } from 'node:crypto';

const SAFE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,240}$/;

/** Normalises `\` to `/` and rejects anything that could leave the bucket or the storage root. */
export function assertSafeStorageKey(key: string): string {
  const normalized = key.replace(/\\/g, '/');
  if (normalized.includes('..') || normalized.includes('\0') || !SAFE_KEY.test(normalized)) {
    throw new Error(`Unsafe storage key: ${JSON.stringify(key)}`);
  }
  return normalized;
}

const cleanExt = (ext: string) => ext.replace(/^\./, '').toLowerCase();

export function buildUploadKey(fileId: string, ext: string, now = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return assertSafeStorageKey(`uploads/${yyyy}/${mm}/${fileId}.${cleanExt(ext)}`);
}

export function buildPreviewKey(sha256: string, partIndex = 1): string {
  return assertSafeStorageKey(`previews/${sha256.slice(0, 2)}/${sha256}_p${partIndex}.glb`);
}

export function buildSliceOutputKey(sliceKeyHash: string): string {
  return assertSafeStorageKey(`slices/${sliceKeyHash.slice(0, 2)}/${sliceKeyHash}.gcode.3mf`);
}

export function buildCatalogPhotoKey(slug: string, index: number, ext: string): string {
  const rand = randomBytes(4).toString('hex');
  return assertSafeStorageKey(`catalog/${slug}/photo_${index}_${rand}.${cleanExt(ext)}`);
}

export function buildLicenseProofKey(licenseId: string, ext: string): string {
  return assertSafeStorageKey(`licenses/${licenseId}/proof.${cleanExt(ext)}`);
}
