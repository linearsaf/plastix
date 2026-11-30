'use client';

import { useId } from 'react';
import { focusRing } from '@/components/ui/tone.ts';
import { useRovingRadio } from '@/components/ui/use-roving-radio.ts';
import { cx } from '@/lib/cx.ts';
import type { ProductFilamentOption } from '@/lib/server/library.ts';

export interface FilamentSwatchesProps {
  /** Visible group caption, also the radiogroup's accessible name. */
  label: string;
  options: readonly ProductFilamentOption[];
  value: string;
  onChange: (id: string) => void;
}

/** Filament colour picker: a radiogroup of data-coloured swatches in 44 px touch targets. */
export function FilamentSwatches({ label, options, value, onChange }: FilamentSwatchesProps) {
  const labelId = useId();
  const { itemProps } = useRovingRadio(
    options.map((o) => o.id),
    value,
    onChange,
  );

  return (
    <div className="flex flex-col gap-1">
      <span id={labelId} className="font-mono text-[11.5px] tracking-[0.06em] text-ink-soft uppercase">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-0.5">
        {options.map((filament) => {
          const checked = filament.id === value;
          return (
            <button
              key={filament.id}
              type="button"
              aria-label={filament.colorName}
              title={filament.colorName}
              {...itemProps(filament.id)}
              className={cx(
                'flex size-11 cursor-pointer items-center justify-center bg-transparent p-0',
                focusRing.paper,
              )}
            >
              <span
                aria-hidden="true"
                data-squircle={7}
                className={cx(
                  'sq-swatch size-7 border transition-[border-color,box-shadow] duration-(--duration-fast) ease-out',
                  checked ? 'border-ink ring-2 ring-ink ring-offset-2 ring-offset-raised' : 'border-ink/15',
                )}
                style={{ backgroundColor: filament.colorHex }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
