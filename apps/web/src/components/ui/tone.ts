/**
 * The surface a primitive sits on. `paper` = paper/raised canvas (forest ink);
 * `dark` = forest or plum panels (paper ink, chartreuse accents and focus ring).
 */
export type Tone = 'paper' | 'dark';

/** Focus ring per surface: cobalt reads on paper, but is only 2.3:1 on forest, so dark uses chartreuse. */
export const focusRing: Record<Tone, string> = {
  paper: 'focus-visible:outline-cobalt',
  dark: 'focus-visible:outline-chartreuse',
};

/**
 * Hover on an interactive cell: a 1px inset accent outline (cobalt on paper; chartreuse on dark,
 * since cobalt is 2.3:1 on forest) over the raised background (a paper tint on dark). Tailwind
 * gates `hover:` behind `(hover: hover)`; the global reduced-motion rule silences the transition.
 */
export const cellHover: Record<Tone, string> = {
  paper: 'hover:bg-raised hover:inset-ring-1 hover:inset-ring-cobalt',
  dark: 'hover:bg-paper/8 hover:inset-ring-1 hover:inset-ring-chartreuse',
};

/** The transition every hovering cell shares. */
export const cellTransition =
  'transition-[background-color,box-shadow,border-color] duration-(--duration-fast) ease-out';
