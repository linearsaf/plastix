import { cx } from '@/lib/cx.ts';

/** Palette tokens a tile (filament colour, category) can take. Rendered via `var(--color-<name>)`. */
export type TileColor = 'forest' | 'plum' | 'cobalt' | 'chartreuse' | 'coral' | 'paper';

export interface TileProps {
  color: TileColor;
  /** Edge length in px. */
  size?: number;
  className?: string;
}

/**
 * Glossy squircle: palette colour, top-lit gloss and a 1px edge drawn from currentColor,
 * so a forest tile still reads on a forest panel and a paper tile on paper. Decorative.
 */
export function Tile({ color, size = 22, className }: TileProps) {
  return (
    <span
      aria-hidden="true"
      className={cx('gloss inline-block shrink-0 rounded-tile inset-ring inset-ring-current/20', className)}
      style={{ width: size, height: size, backgroundColor: `var(--color-${color})` }}
    />
  );
}
