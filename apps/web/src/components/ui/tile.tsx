import { cx } from '@/lib/cx.ts';

/** Palette tokens a tile (filament colour, category) can take. Rendered via `var(--color-<name>)`. */
export type TileColor = 'ink' | 'glacier' | 'ink-soft' | 'glacier-deep' | 'racing' | 'paper';

export interface TileProps {
  color: TileColor;
  /** Edge length in px. */
  size?: number;
  className?: string;
}

/**
 * Glossy squircle badge: palette colour, top-lit sheen and a 1px edge drawn from currentColor. Decorative.
 */
export function Tile({ color, size = 22, className }: TileProps) {
  return (
    <span
      aria-hidden="true"
      data-squircle={8}
      className={cx('sq-badge gloss inline-block shrink-0 inset-ring inset-ring-current/15', className)}
      style={{ width: size, height: size, backgroundColor: `var(--color-${color})` }}
    />
  );
}
