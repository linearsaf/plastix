'use client';

import { cx } from '@/lib/cx.ts';

export interface ProgressProps {
  /** Progress in [0, 1]; `null` while there is nothing to measure yet (queued, requesting). */
  value: number | null;
  /** Accessible name, e.g. the current phase. */
  label: string;
  /** Hide the fill (no work in progress) without removing the track. */
  idle?: boolean;
  className?: string;
}

/**
 * The chartreuse slicing bar on the cobalt panel (cobalt does not read on cobalt): the same 4 px
 * track as the homepage panel, so the panel height never changes. Indeterminate: a short segment
 * sweeps the track; under reduced motion a quiet full-width tint says "working" instead.
 */
export function Progress({ value, label, idle = false, className }: ProgressProps) {
  const percent = value === null ? undefined : Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={idle ? undefined : percent}
      className={cx('relative h-1 overflow-hidden bg-paper/16', className)}
    >
      {!idle &&
        (percent === undefined ? (
          <span className="absolute inset-y-0 left-0 w-1/3 animate-[stage-scan_1100ms_var(--ease-out)_infinite] bg-chartreuse motion-reduce:w-full motion-reduce:animate-none motion-reduce:bg-chartreuse/40" />
        ) : (
          <span
            className="absolute inset-y-0 left-0 bg-chartreuse transition-[width] duration-(--duration-base) ease-out"
            style={{ width: `${percent}%` }}
          />
        ))}
    </div>
  );
}
