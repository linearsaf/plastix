import { createHash } from 'node:crypto';

/** `auto` (file orientation) or `x,y,z` in degrees, each wrapped to [0, 360) at 0.1° precision. */
export function normalizeRotation(rotation: readonly [number, number, number] | null): string {
  if (!rotation) return 'auto';
  const parts = rotation.map((deg) => {
    const rounded = Math.round(deg * 10) / 10;
    return Number((((rounded % 360) + 360) % 360).toFixed(1));
  });
  return parts.every((d) => d === 0) ? 'auto' : parts.join(',');
}

export interface SliceCacheKeyInput {
  sha256: string;
  materialCode: string;
  presetCode: string;
  nozzleMm: number;
  scaleFactorBp: number;
  orientation: string;
  profileVersion: string;
}

/** PRD §5 cache key: file hash + material + preset + nozzle + scale + orientation + profile version. */
export function sliceCacheKey(input: SliceCacheKeyInput): string {
  const fields = [
    input.sha256,
    input.materialCode,
    input.presetCode,
    input.nozzleMm,
    input.scaleFactorBp,
    input.orientation,
    input.profileVersion,
  ];
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}
