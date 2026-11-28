/**
 * The surface a primitive sits on:
 * - `paper`: Polar White / Pure Surface canvas (`paper` / `raised`, Carbon `ink`)
 * - `glacier`: Glacier Blue configurator panel (`glacier`, `ink` / `glacier-ink`)
 * - `dark`: Cool Dark 3D stage (`stage-dark-edge`–`stage-dark-center`, `paper` ink, `glacier` accents)
 */
export type Tone = 'paper' | 'glacier' | 'dark';

export const focusRing: Record<Tone, string> = {
  paper: 'focus-visible:outline-glacier-deep',
  glacier: 'focus-visible:outline-ink',
  dark: 'focus-visible:outline-glacier',
};

export const cellHover: Record<Tone, string> = {
  paper: 'hover:bg-raised hover:border-glacier-deep',
  glacier: 'hover:bg-raised/45 hover:text-ink',
  dark: 'hover:bg-paper/10 hover:inset-ring-1 hover:inset-ring-glacier',
};

/** The transition every hovering cell shares. */
export const cellTransition =
  'transition-[background-color,box-shadow,border-color] duration-(--duration-fast) ease-out';
