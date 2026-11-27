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
 * own padding and may span (`col-span-2`). Each cell draws its own right and bottom rule inside
 * its box, so every cell is closed, including a ragged last row (the cell above an empty slot
 * closes its bottom, the last cell closes its right). Framed, the grid adds the top/left edge.
 * Unframed, the grid is 1px wider and taller than its slot and clips that extra pixel, which
 * hides only the outermost right/bottom rules. Columns live in `--cols`, so a responsive class
 * like `@md:grid-cols-[1fr_1fr_1.4fr]` still overrides. Unframed content is clipped at the grid
 * edge: give focusable cells an inset focus ring (`focus-visible:-outline-offset-2`).
 */
export function CellGrid({ cols, tone = 'paper', framed = true, className, children }: CellGridProps) {
  const template = typeof cols === 'number' ? `repeat(${cols}, minmax(0, 1fr))` : cols;
  return (
    <div
      className={cx(
        'grid grid-cols-(--cols)',
        '*:min-w-0 *:border-r *:border-b',
        rule[tone].cells,
        framed
          ? cx('border-t border-l', rule[tone].frame)
          : 'w-[calc(100%+1px)] -mb-px [clip-path:inset(0_1px_1px_0)]',
        className,
      )}
      style={{ '--cols': template } as CSSProperties}
    >
      {children}
    </div>
  );
}
