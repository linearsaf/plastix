import type { CSSProperties, ReactNode } from 'react';
import { cx } from '@/lib/cx.ts';
import type { Tone } from './tone.ts';

export interface CellGridProps {
  /** Column count, or a grid-template-columns value such as `'1fr 1fr 1.4fr'`. */
  cols: number | string;
  tone?: Tone;
  /** Outer hairline frame. Turn off when the grid sits inside a panel that already draws its edges. */
  framed?: boolean;
  className?: string;
  children: ReactNode;
}

const rule: Record<Tone, { frame: string; cells: string }> = {
  paper: { frame: 'border-line', cells: '*:border-line' },
  dark: { frame: 'border-paper/16', cells: '*:border-paper/16' },
};

/**
 * Gapless grid ruled by 1px hairlines between cells. Every child is a cell; cells bring their
 * own padding and may span (`col-span-2`). Each cell draws its left/top rule and the grid clips
 * the outermost ones, so ragged last rows and spans stay clean. Columns live in `--cols`, so a
 * responsive class like `md:grid-cols-[1fr_1fr_1.4fr]` still overrides. Content is clipped at the
 * grid edge: give focusable cells an inset focus ring (`focus-visible:-outline-offset-2`).
 */
export function CellGrid({ cols, tone = 'paper', framed = true, className, children }: CellGridProps) {
  const template = typeof cols === 'number' ? `repeat(${cols}, minmax(0, 1fr))` : cols;
  return (
    <div
      className={cx(
        'grid grid-cols-(--cols) overflow-hidden',
        '*:-mt-px *:-ml-px *:min-w-0 *:border-t *:border-l',
        rule[tone].cells,
        framed && cx('border', rule[tone].frame),
        className,
      )}
      style={{ '--cols': template } as CSSProperties}
    >
      {children}
    </div>
  );
}
