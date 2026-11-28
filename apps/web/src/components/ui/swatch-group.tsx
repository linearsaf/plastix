'use client';

import { useId } from 'react';
import { cx } from '@/lib/cx.ts';
import { Tile, type TileColor } from './tile.tsx';
import { cellHover, focusRing, type Tone } from './tone.ts';
import { useRovingRadio } from './use-roving-radio.ts';

export interface SwatchOption<T extends string = string> {
  id: T;
  label: string;
  color: TileColor;
}

export interface SwatchGroupProps<T extends string = string> {
  /** Visible group caption, also the radiogroup's accessible name. */
  label: string;
  options: readonly SwatchOption<T>[];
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

const swatch: Record<Tone, { on: string; off: string }> = {
  paper: {
    on: 'border-ink bg-raised text-ink font-bold shadow-sm',
    off: `border-line-strong bg-raised/60 text-ink ${cellHover.paper}`,
  },
  glacier: {
    on: 'border-ink bg-raised text-ink font-bold shadow-sm',
    off: `border-ink/15 bg-raised/35 text-ink/85 ${cellHover.glacier}`,
  },
  dark: {
    on: 'border-glacier bg-glacier/20 text-paper font-bold',
    off: `border-paper/25 text-paper ${cellHover.dark}`,
  },
};

/** Material/colour picker: a radiogroup of squircle swatches. */
export function SwatchGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  tone = 'paper',
  className,
}: SwatchGroupProps<T>) {
  const labelId = useId();
  const { itemProps } = useRovingRadio(
    options.map((o) => o.id),
    value,
    onChange,
  );

  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <span
        id={labelId}
        className={cx('text-[12px] font-semibold leading-4 tracking-[0.06em] uppercase', caption[tone])}
      >
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {options.map((option) => {
          const look = swatch[tone];
          return (
            <button
              key={option.id}
              type="button"
              data-squircle={12}
              {...itemProps(option.id)}
              className={cx(
                'sq-control inline-flex h-9 cursor-pointer items-center gap-2 border pr-3 pl-2 text-[13px] font-semibold leading-none whitespace-nowrap',
                'transition-[border-color,background-color,box-shadow] duration-(--duration-fast) ease-out',
                option.id === value ? look.on : look.off,
                focusRing[tone],
              )}
            >
              <Tile color={option.color} size={18} />
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
