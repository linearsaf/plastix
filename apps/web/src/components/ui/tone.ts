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
