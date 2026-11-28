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
  glacier: { frame: 'border-ink/10', cells: '*:border-ink/10' },
  dark: { frame: 'border-paper/16', cells: '*:border-paper/16' },
};

/**
 * Gapless grid ruled by 1px hairlines between cells. Every child is a cell; cells bring their
 * own padding and may span (`col-span-2`).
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
