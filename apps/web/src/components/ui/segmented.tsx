'use client';

import { useId } from 'react';
import { cx } from '@/lib/cx.ts';
import { cellHover, focusRing, type Tone } from './tone.ts';
import { useRovingRadio } from './use-roving-radio.ts';

export interface SegmentedOption<T extends string = string> {
  id: T;
  label: string;
  /** Secondary value under the label, set in Fragment Mono (e.g. layer height "0,20"). */
  sub?: string;
}

export interface SegmentedProps<T extends string = string> {
  /** Visible group caption, also the radiogroup's accessible name. */
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (id: T) => void;
  tone?: Tone;
  className?: string;
}

const caption: Record<Tone, string> = {
  paper: 'text-ink-soft',
  dark: 'text-on-dark-soft',
};

const frame: Record<Tone, string> = {
  paper: 'border-line-strong',
  dark: 'border-paper/25',
};

const segment: Record<Tone, { on: string; off: string; subOn: string; subOff: string }> = {
  paper: {
    on: 'bg-forest text-paper',
    off: `text-forest ${cellHover.paper}`,
    subOn: 'text-paper/75',
    subOff: 'text-ink-soft',
  },
  dark: {
    on: 'bg-chartreuse text-forest',
    off: `text-paper ${cellHover.dark}`,
    subOn: 'text-forest/75',
    subOff: 'text-on-dark-soft',
  },
};

/** Equal-width preset switch with hairline dividers (the forest panel's "Kualitas cetak"). */
export function Segmented<T extends string>({
  label,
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

  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <span id={labelId} className={cx('text-[12px] font-medium leading-4', caption[tone])}>
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className={cx('grid border', frame[tone])}
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option, index) => {
          const checked = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              {...itemProps(option.id)}
              className={cx(
                'relative flex min-h-12 min-w-0 cursor-pointer flex-col items-center justify-center gap-1 px-2 py-2 text-center',
                'transition-[background-color,color,box-shadow] duration-(--duration-fast) ease-out focus-visible:z-10',
                index > 0 && cx('border-l', checked ? 'border-l-transparent' : frame[tone]),
                checked ? look.on : look.off,
                focusRing[tone],
              )}
            >
              <span className="text-[13px] font-semibold leading-4">{option.label}</span>
              {option.sub !== undefined && (
                <span
                  className={cx(
                    'font-mono text-[12px] leading-none transition-colors duration-(--duration-fast) ease-out',
                    checked ? look.subOn : look.subOff,
                  )}
                >
                  {option.sub}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
