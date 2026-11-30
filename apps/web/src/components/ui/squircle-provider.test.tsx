import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const supportsNativeSquircle = vi.fn<() => boolean>();
vi.mock('@/lib/squircle.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/squircle.ts')>()),
  supportsNativeSquircle,
}));

const { SquircleProvider } = await import('./squircle-provider.tsx');

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('SquircleProvider', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    supportsNativeSquircle.mockReset();
  });

  it('marks <html> when it falls back to clip-path, so focus rings move inside', () => {
    supportsNativeSquircle.mockReturnValue(false);
    const { unmount } = render(<SquircleProvider />);
    expect(document.documentElement.hasAttribute('data-squircle-fallback')).toBe(true);
    unmount();
    expect(document.documentElement.hasAttribute('data-squircle-fallback')).toBe(false);
  });

  it('leaves <html> unmarked when corner-shape is native', () => {
    supportsNativeSquircle.mockReturnValue(true);
    render(<SquircleProvider />);
    expect(document.documentElement.hasAttribute('data-squircle-fallback')).toBe(false);
  });
});
