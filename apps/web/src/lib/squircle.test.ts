import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSquirclePath, supportsNativeSquircle } from './squircle.ts';

describe('buildSquirclePath', () => {
  it('generates a closed cubic bezier superellipse path for standard dimensions', () => {
    const path = buildSquirclePath(200, 100, 16);
    expect(path.startsWith('M ')).toBe(true);
    expect(path.endsWith(' Z')).toBe(true);
    expect(path).toContain('C ');
  });

  it('clamps corner curves to half the smallest side on compact elements', () => {
    const path = buildSquirclePath(24, 24, 32);
    expect(path.startsWith('M 12,0')).toBe(true);
    expect(path).toContain('L 12,0');
    expect(path).not.toContain('NaN');
  });
});

describe('supportsNativeSquircle', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns true when CSS.supports reports corner-shape: squircle', () => {
    vi.stubGlobal('CSS', {
      supports: (prop: string, val: string) => prop === 'corner-shape' && val === 'squircle',
    });
    expect(supportsNativeSquircle()).toBe(true);
  });

  it('returns false when corner-shape is unsupported', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    expect(supportsNativeSquircle()).toBe(false);
  });
});
