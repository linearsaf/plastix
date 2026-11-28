import { describe, expect, it } from 'vitest';
import { normalizeRotation, sliceCacheKey } from './cache-key.ts';
import { CURATED_PRESLICE, sliceJobData } from './jobs.ts';

const KEY = {
  sha256: 'a'.repeat(64),
  materialCode: 'PLA',
  presetCode: 'standar',
  nozzleMm: 0.4,
  scaleFactorBp: 10_000,
  orientation: 'auto',
  profileVersion: '02.09.02.62+stock',
} as const;

describe('normalizeRotation', () => {
  it('treats no rotation and full turns as the file orientation', () => {
    expect(normalizeRotation(null)).toBe('auto');
    expect(normalizeRotation([0, 0, 0])).toBe('auto');
    expect(normalizeRotation([0, 0, 360])).toBe('auto');
    expect(normalizeRotation([720, -360, 359.97])).toBe('auto');
  });

  it('wraps negatives and keeps 0.1 degree precision', () => {
    expect(normalizeRotation([0, 0, 90])).toBe('0,0,90');
    expect(normalizeRotation([-90, 0, 0])).toBe('270,0,0');
    expect(normalizeRotation([12.345, 0, 0])).toBe('12.3,0,0');
  });
});

describe('sliceCacheKey', () => {
  it('is a sha256 hex that ignores property order', () => {
    const reordered = Object.fromEntries(Object.entries(KEY).reverse()) as unknown as typeof KEY;
    expect(sliceCacheKey(KEY)).toMatch(/^[0-9a-f]{64}$/);
    expect(sliceCacheKey(reordered)).toBe(sliceCacheKey(KEY));
  });

  it('changes with every input, including the profile version', () => {
    const base = sliceCacheKey(KEY);
    const variants = [
      { sha256: 'b'.repeat(64) },
      { materialCode: 'PETG' },
      { presetCode: 'kuat' },
      { nozzleMm: 0.6 },
      { scaleFactorBp: 10_001 },
      { orientation: '0,0,90' },
      { profileVersion: '02.09.02.62+abc123def456' },
    ];
    for (const v of variants) expect(sliceCacheKey({ ...KEY, ...v })).not.toBe(base);
  });
});

describe('sliceJobData', () => {
  const ok = {
    modelFileId: '0193a5f0-7c4e-7a8b-9c2d-1e3f4a5b6c7d',
    materialCode: 'PLA',
    presetCode: 'standar',
    nozzleMm: 0.4,
    scaleFactorBp: 10_000,
    rotationDeg: null,
    source: 'upload',
  };

  it('accepts a valid job and rejects scale outside 1 %–10 160 % (unit factor × 10 %–400 %)', () => {
    expect(sliceJobData.parse(ok)).toEqual(ok);
    // A 2 mm model saved in inches, at 400 %; a model in tenths of a millimetre, at 10 %.
    expect(sliceJobData.safeParse({ ...ok, scaleFactorBp: 1_016_000 }).success).toBe(true);
    expect(sliceJobData.safeParse({ ...ok, scaleFactorBp: 100 }).success).toBe(true);
    expect(sliceJobData.safeParse({ ...ok, scaleFactorBp: 99 }).success).toBe(false);
    expect(sliceJobData.safeParse({ ...ok, scaleFactorBp: 1_016_001 }).success).toBe(false);
    expect(sliceJobData.safeParse({ ...ok, nozzleMm: 0.5 }).success).toBe(false);
    expect(sliceJobData.safeParse({ ...ok, presetCode: 'standard' }).success).toBe(false);
  });
});

describe('CURATED_PRESLICE', () => {
  it('is PLA on every preset plus PETG Standar (ADR 0003)', () => {
    expect(CURATED_PRESLICE).toEqual([
      { materialCode: 'PLA', presetCode: 'detail' },
      { materialCode: 'PLA', presetCode: 'standar' },
      { materialCode: 'PLA', presetCode: 'cepat' },
      { materialCode: 'PLA', presetCode: 'kuat' },
      { materialCode: 'PETG', presetCode: 'standar' },
    ]);
  });
});
