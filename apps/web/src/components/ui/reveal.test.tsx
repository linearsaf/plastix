import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Reveal } from './reveal.tsx';

type Callback = (entries: Array<Partial<IntersectionObserverEntry>>) => void;

const observers: Array<{ callback: Callback; disconnect: ReturnType<typeof vi.fn> }> = [];

class FakeIntersectionObserver {
  callback: Callback;
  disconnect = vi.fn();
  observe = vi.fn();
  unobserve = vi.fn();
  takeRecords = vi.fn(() => []);
  constructor(callback: Callback) {
    this.callback = callback;
    observers.push(this);
  }
}

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query.includes('prefers-reduced-motion: reduce'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function revealRoot() {
  return screen.getByText('Muat di pelat').parentElement as HTMLElement;
}

afterEach(() => {
  vi.unstubAllGlobals();
  observers.length = 0;
});

describe('Reveal', () => {
  it('shows content without any animation class when reduced motion is requested', () => {
    stubReducedMotion(true);
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);

    render(
      <Reveal>
        <p>Muat di pelat</p>
      </Reveal>,
    );

    expect(screen.getByText('Muat di pelat')).toBeTruthy();
    expect(revealRoot().className).not.toMatch(/reveal/);
    expect(observers).toHaveLength(0);
  });

  it('shows content without any animation class when IntersectionObserver is missing', () => {
    stubReducedMotion(false);
    vi.stubGlobal('IntersectionObserver', undefined);

    render(
      <Reveal>
        <p>Muat di pelat</p>
      </Reveal>,
    );

    expect(revealRoot().className).not.toMatch(/reveal/);
  });

  it('leaves content that is already on screen alone', () => {
    stubReducedMotion(false);
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);

    render(
      <Reveal>
        <p>Muat di pelat</p>
      </Reveal>,
    );
    act(() =>
      observers[0]?.callback([{ isIntersecting: true, boundingClientRect: { top: 120 } as DOMRect }]),
    );

    expect(revealRoot().className).not.toMatch(/reveal/);
    expect(observers[0]?.disconnect).toHaveBeenCalled();
  });

  it('arms content below the fold and plays the enter class once it scrolls in', () => {
    stubReducedMotion(false);
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);

    render(
      <Reveal delay={120}>
        <p>Muat di pelat</p>
      </Reveal>,
    );
    act(() =>
      observers[0]?.callback([{ isIntersecting: false, boundingClientRect: { top: 4000 } as DOMRect }]),
    );
    expect(revealRoot().className).toMatch(/\breveal-from\b/);

    act(() =>
      observers[0]?.callback([{ isIntersecting: true, boundingClientRect: { top: 600 } as DOMRect }]),
    );
    expect(revealRoot().className).toMatch(/\breveal-in\b/);
    expect(revealRoot().className).not.toMatch(/\breveal-from\b/);
    expect(revealRoot().style.getPropertyValue('--reveal-delay')).toBe('120ms');
    expect(observers[0]?.disconnect).toHaveBeenCalled();
  });
});
