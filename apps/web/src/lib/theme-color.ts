/**
 * Browser chrome colour (`<meta name="theme-color">`). A meta tag cannot read CSS variables, so this
 * mirrors `--color-paper` in globals.css; `tokens.test.ts` fails if the two drift apart.
 */
export const THEME_COLOR = '#f1f3f4';
