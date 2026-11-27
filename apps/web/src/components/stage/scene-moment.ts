import { useRef } from 'react';

/**
 * The scene's clock for one model's landing moment: milliseconds since the first frame this
 * component rendered (so a model that arrives while the stage is off screen lands when it is seen).
 * `instant` reads Infinity: the moment is already over.
 */
export function useSceneMoment(instant: boolean): (now: number) => number {
  const start = useRef<number | undefined>(undefined);
  return (now) => {
    if (instant) return Number.POSITIVE_INFINITY;
    start.current ??= now;
    return (now - start.current) * 1000;
  };
}
