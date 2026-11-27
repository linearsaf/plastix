import type { ReactNode } from 'react';
import { cx } from '@/lib/cx.ts';
import type { Tone } from './tone.ts';

export interface FigureProps {
  /** Small Archivo caption ("Berat", "Harga / unit"). */
  label: string;
  /** The measurement, already formatted ("41", "2 j 18 m", "Rp 38.500"). */
  value: ReactNode;
  /** Trailing unit, set softer than the number ("g", "mm"). */
  unit?: string;
  /** The figure the reader came for (price): larger, highlighted. */
  emphasis?: boolean;
  tone?: Tone;
  className?: string;
}

const ink: Record<Tone, { label: string; value: string; unit: string }> = {
  paper: { label: 'text-ink-soft', value: 'text-forest', unit: 'text-ink-soft' },
  dark: { label: 'text-on-dark-soft', value: 'text-paper', unit: 'text-on-dark-soft' },
};

const emphasized: Record<Tone, { cell: string; label: string; value: string; unit: string }> = {
  // Chartreuse never as text on paper: the highlight goes behind forest ink instead.
  paper: { cell: 'bg-chartreuse/25', label: 'text-ink-soft', value: 'text-forest', unit: 'text-ink-soft' },
  // The tint lifts the ground, so the caption steps up from on-dark-soft to stay above 4.5:1.
  dark: {
    cell: 'bg-chartreuse/10',
    label: 'text-paper/75',
    value: 'text-chartreuse',
    unit: 'text-chartreuse/75',
  },
};

/** A labelled measurement: small Archivo caption over a Fragment Mono value. Fills its CellGrid cell. */
export function Figure({ label, value, unit, emphasis = false, tone = 'paper', className }: FigureProps) {
  const look = emphasis ? emphasized[tone] : ink[tone];
  return (
    <div
      className={cx(
        'flex min-w-0 flex-col justify-start gap-2 px-[18px] py-3.5',
        emphasis && emphasized[tone].cell,
        className,
      )}
    >
      <span className={cx('text-[12px] font-medium leading-4', look.label)}>{label}</span>
      <span
        className={cx(
          'font-mono leading-none whitespace-nowrap',
          emphasis ? 'text-[26px] tracking-[-0.02em]' : 'text-[20px]',
          look.value,
        )}
      >
        {value}
        {unit !== undefined && <span className={cx('ml-[0.35em]', look.unit)}>{unit}</span>}
      </span>
    </div>
  );
}
