'use client';

import { type ReactNode, useId } from 'react';
import { cx } from '@/lib/cx.ts';
import { focusRing, type Tone } from './tone.ts';
import { useRovingRadio } from './use-roving-radio.ts';

export interface SegmentedOption<T extends string = string> {
  id: T;
  label: string;
  /** Secondary value under the label, set in Fragment Mono (e.g. layer height "0,20"). */
  sub?: string;
  /** A short tag pinned over the segment's top edge (e.g. "Rekomendasi"); part of its accessible name. */
  badge?: string;
}

export interface SegmentedProps<T extends string = string> {
  /** Visible group caption, also the radiogroup's accessible name. */
  label: string;
  /** Optional inline hint/readout aligned to the right of the caption. */
  captionRight?: ReactNode;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (id: T) => void;
  tone?: Tone;
  className?: string;
}

const caption: Record<Tone, string> = {
  paper: 'text-ink-soft',
  glacier: 'text-glacier-ink',
  dark: 'text-paper/75',
};

const track: Record<Tone, string> = {
  paper: 'border border-line bg-ink/[0.06]',
  glacier: 'bg-ink/[0.07]',
  dark: 'bg-paper/10',
};

const segment: Record<Tone, { on: string; off: string; subOn: string; subOff: string }> = {
  paper: {
    on: 'bg-raised text-slate font-bold shadow-sm',
    off: 'bg-transparent text-ink-soft font-semibold hover:bg-raised/60 hover:text-slate',
    subOn: 'text-ink-soft',
    subOff: 'text-ink/75',
  },
  glacier: {
    on: 'bg-raised text-ink font-bold shadow-sm',
    off: 'bg-transparent text-ink/80 font-semibold hover:bg-raised/45 hover:text-ink',
    subOn: 'text-ink-soft',
    subOff: 'text-glacier-ink',
  },
  dark: {
    on: 'bg-glacier text-ink font-bold shadow-sm',
    off: 'bg-transparent text-paper/80 font-semibold hover:bg-paper/10 hover:text-paper',
    subOn: 'text-glacier-ink',
    subOff: 'text-paper/65',
  },
};

/** Apple-style segmented control with squircle track and elevated active pill. */
export function Segmented<T extends string>({
  label,
  captionRight,
  options,
  value,
  onChange,
  tone = 'paper',
  className,
}: SegmentedProps<T>) {
  const labelId = useId();
  const { itemProps } = useRovingRadio(
    options.map((o) => o.id),
    value,
    onChange,
  );
  const look = segment[tone];
  const hasSub = options.some((o) => o.sub !== undefined);

  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <div className="flex items-center justify-between gap-2">
        <span
          id={labelId}
          className={cx('text-[12px] font-semibold leading-4 tracking-[0.06em] uppercase', caption[tone])}
        >
          {label}
        </span>
        {captionRight}
      </div>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        data-squircle={16}
        className={cx('sq-group grid gap-1 p-1', track[tone])}
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => {
          const checked = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              data-squircle={12}
              {...itemProps(option.id)}
              className={cx(
                'sq-control relative flex min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 px-2 text-center',
                hasSub ? 'min-h-[52px] py-1.5' : 'min-h-11',
                'transition-[background-color,color,box-shadow] duration-(--duration-fast) ease-out focus-visible:z-10',
                checked ? look.on : look.off,
                focusRing[tone],
              )}
            >
              <span className="text-[13px] leading-4">{option.label}</span>
              {option.sub !== undefined && (
                <span
                  className={cx(
                    'font-mono text-[11.5px] font-normal leading-none transition-colors duration-(--duration-fast) ease-out',
                    checked ? look.subOn : look.subOff,
                  )}
                >
                  {option.sub}
                </span>
              )}
              {option.badge !== undefined && (
                <span
                  data-squircle={8}
                  className="sq-badge pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 bg-slate px-1.5 font-mono text-[11px] leading-4 font-medium whitespace-nowrap text-raised"
                >
                  <span className="sr-only">, </span>
                  {option.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
