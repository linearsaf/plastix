import type { ReactNode } from 'react';
import { cx } from '@/lib/cx.ts';
import type { Tone } from './tone.ts';

export interface FigureProps {
  /** Small Space Grotesk caption ("Berat", "Harga / unit"). */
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
  paper: { label: 'text-ink-soft', value: 'text-ink', unit: 'text-ink-soft' },
  glacier: { label: 'text-glacier-ink font-medium', value: 'text-ink', unit: 'text-glacier-ink' },
  dark: { label: 'text-paper/70', value: 'text-paper', unit: 'text-paper/70' },
};

const emphasized: Record<Tone, { cell: string; label: string; value: string; unit: string }> = {
  paper: {
    cell: 'bg-glacier/25',
    label: 'text-ink-soft font-semibold',
    value: 'text-slate',
    unit: 'text-ink-soft',
  },
  glacier: {
    cell: 'bg-raised/55',
    label: 'text-glacier-ink font-semibold',
    value: 'font-semibold text-slate',
    unit: 'text-glacier-ink',
  },
  dark: {
    cell: 'bg-glacier/15',
    label: 'text-paper/80 font-semibold',
    value: 'font-semibold text-glacier',
    unit: 'text-glacier/80',
  },
};

/** A labelled measurement: small Space Grotesk caption over a JetBrains Mono value. Fills its CellGrid cell. */
export function Figure({ label, value, unit, emphasis = false, tone = 'paper', className }: FigureProps) {
  const look = emphasis ? emphasized[tone] : ink[tone];
  return (
    <div
      className={cx(
        'flex min-w-0 flex-col justify-start gap-1.5 px-5 py-4',
        emphasis && emphasized[tone].cell,
        className,
      )}
    >
      <span className={cx('text-[11.5px] leading-4', look.label)}>{label}</span>
      <span
        className={cx(
          'font-mono leading-none whitespace-nowrap tabular',
          emphasis ? 'text-[24px] tracking-[-0.02em]' : 'text-[20px]',
          look.value,
        )}
      >
        {value}
        {unit !== undefined && <span className={cx('ml-[0.3em] text-[14px]', look.unit)}>{unit}</span>}
      </span>
    </div>
  );
}
