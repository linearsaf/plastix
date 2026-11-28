import type { ReactNode } from 'react';
import { type AppHref, Link } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import { Tile, type TileColor } from './tile.tsx';
import { cellHover, focusRing, type Tone } from './tone.ts';

export interface ChipProps {
  /** Leading glossy squircle badge in a palette colour (category, filament). */
  tileColor?: TileColor;
  /** Makes the chip a locale-aware link that lifts on hover. */
  href?: AppHref;
  tone?: Tone;
  className?: string;
  children: ReactNode;
}

const surface: Record<Tone, string> = {
  paper: 'border-line bg-raised text-ink',
  glacier: 'border-ink/15 bg-raised/70 text-ink',
  dark: 'border-paper/20 bg-paper/10 text-paper',
};

const lift: Record<Tone, string> = {
  paper: `hover:-translate-y-px hover:shadow-pop ${cellHover.paper}`,
  glacier: `hover:-translate-y-px hover:shadow-pop ${cellHover.glacier}`,
  dark: `hover:-translate-y-px hover:shadow-pop-dark ${cellHover.dark}`,
};

/** Squircle label pill with an optional leading badge, e.g. a category in the "Belum punya file?" band. */
export function Chip({ tileColor, href, tone = 'paper', className, children }: ChipProps) {
  const classes = cx(
    'sq-tile inline-flex h-10 items-center gap-2.5 border text-[14px] font-semibold leading-none whitespace-nowrap',
    tileColor ? 'pr-4 pl-2' : 'px-3.5',
    surface[tone],
    href &&
      cx(
        'transition-[translate,box-shadow,border-color,background-color] duration-(--duration-fast) ease-out active:translate-y-0',
        lift[tone],
        focusRing[tone],
      ),
    className,
  );
  const content = (
    <>
      {tileColor && <Tile color={tileColor} />}
      <span>{children}</span>
    </>
  );

  return href ? (
    <Link href={href} data-squircle={14} className={classes}>
      {content}
    </Link>
  ) : (
    <span data-squircle={14} className={classes}>
      {content}
    </span>
  );
}
