'use client';

import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { cx } from '@/lib/cx.ts';

export interface RevealProps {
  /** Stagger in ms, applied when the entrance plays. */
  delay?: number;
  className?: string;
  children: ReactNode;
}

type Phase = 'idle' | 'armed' | 'in';

function motionAllowed() {
  if (typeof IntersectionObserver === 'undefined') return false;
  if (typeof matchMedia !== 'function') return true;
  return !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Scroll reveal that never hides content by default. Server render and first paint show the
 * children as-is; only in the browser, with IntersectionObserver and motion allowed, content
 * that starts below the fold is armed (`reveal-from`) and eases in (`reveal-in`) on entry.
 * Content already on screen, or above it, is left alone.
 */
export function Reveal({ delay = 0, className, children }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>('idle');

  useEffect(() => {
    const node = ref.current;
    if (!node || !motionAllowed()) return;

    let first = true;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        if (first) {
          first = false;
          // Judge "below the fold" against the real viewport, not the shrunken rootMargin box,
          // so content peeking in at the bottom edge on load is never hidden.
          const belowFold = !entry.isIntersecting && entry.boundingClientRect.top >= window.innerHeight;
          if (belowFold) setPhase('armed');
          else observer.disconnect();
          return;
        }
        if (entry.isIntersecting) {
          setPhase('in');
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={
        cx(phase === 'armed' && 'reveal-from', phase === 'in' && 'reveal-in', className) || undefined
      }
      style={phase === 'in' && delay > 0 ? ({ '--reveal-delay': `${delay}ms` } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}
