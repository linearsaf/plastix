'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

const REDUCE = '(prefers-reduced-motion: reduce)';

function query(): MediaQueryList | undefined {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(REDUCE)
    : undefined;
}

function subscribe(onChange: () => void) {
  const list = query();
  list?.addEventListener('change', onChange);
  return () => list?.removeEventListener('change', onChange);
}

/** Live `prefers-reduced-motion: reduce`. The server renders as if motion were allowed. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => query()?.matches ?? false,
    () => false,
  );
}

/**
 * Milliseconds since `key` last changed, ticking once per frame until `durationMs`. Without a key,
 * or with reduced motion, the clock reads Infinity: every moment is already over.
 */
export function useMomentClock(key: unknown, reducedMotion: boolean, durationMs: number): number {
  const idle = key === undefined || reducedMotion;
  const [elapsed, setElapsed] = useState(idle ? Number.POSITIVE_INFINITY : 0);
  const [startedFor, setStartedFor] = useState(key);
  if (startedFor !== key) {
    setStartedFor(key);
    setElapsed(idle ? Number.POSITIVE_INFINITY : 0);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new key restarts the clock from zero.
  useEffect(() => {
    if (idle) return;
    let frame = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const time = now - start;
      setElapsed(time >= durationMs ? Number.POSITIVE_INFINITY : time);
      if (time < durationMs) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, idle, durationMs]);

  return idle ? Number.POSITIVE_INFINITY : elapsed;
}
