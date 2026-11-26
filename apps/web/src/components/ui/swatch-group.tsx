'use client';

import { useId } from 'react';
import { cx } from '@/lib/cx.ts';
import { Tile, type TileColor } from './tile.tsx';
import { focusRing, type Tone } from './tone.ts';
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
  dark: 'text-on-dark-soft',
};

const swatch: Record<Tone, { on: string; off: string }> = {
  paper: {
    on: 'border-forest bg-raised text-forest inset-ring inset-ring-forest',
    off: 'border-line-strong bg-raised/60 text-forest hover:border-forest/70 hover:bg-raised',
  },
  dark: {
    on: 'border-chartreuse bg-chartreuse/10 text-paper',
    off: 'border-paper/25 text-paper hover:border-paper/55 hover:bg-paper/5',
  },
};

/** Material/colour picker: a radiogroup of glossy-tile swatches (the forest panel's "Material & warna"). */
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
      <span id={labelId} className={cx('text-[12px] font-medium leading-4', caption[tone])}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {options.map((option) => {
          const look = swatch[tone];
          return (
            <button
              key={option.id}
              type="button"
              {...itemProps(option.id)}
              className={cx(
                'inline-flex h-9 cursor-pointer items-center gap-2 border pr-3 pl-2 text-[13px] font-semibold leading-none whitespace-nowrap',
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
