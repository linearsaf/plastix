import type { DemoFilament } from './demo-filaments.ts';

/*
 * Edge colour for a filament, in the manner of Inventor's "Contrast with Part": the same hue,
 * shifted in lightness (and a little in saturation) so overhang lines and corner details read
 * without a hard black or lime outline. Light plastics get a darker hue-tinted grey, dark ones a
 * lighter, specular-looking grey, mid colours a deeper shade of themselves. Silk and metallic
 * finishes already catch light from the environment, so they shift half as far.
 */

export type Finish = NonNullable<DemoFilament['finish']>;

type RGB = readonly [number, number, number];

/** Relative luminance above this is a light filament; below `DARK_LUMINANCE`, a dark one. */
const LIGHT_LUMINANCE = 0.45;
const DARK_LUMINANCE = 0.08;
/** The edge keeps a legible but gentle contrast with the fill: never a hard outline. */
const MIN_CONTRAST = 1.6;
const MIN_CONTRAST_REFLECTIVE = 1.3;
const MAX_CONTRAST = 6;
const MIN_LIGHTNESS = 0.18;

const toRgb = (hex: string): RGB =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as RGB;

function luminance([r, g, b]: RGB): number {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio of two `#rrggbb` colours. */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(toRgb(a)), luminance(toRgb(b))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function toHsl([r, g, b]: RGB): [h: number, s: number, l: number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

function toHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return `#${[r, g, b]
    .map((v) =>
      Math.round((v + m) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * The edge colour for a `#rrggbb` filament: an HSL shift on the same hue (see above), then nudged
 * until its contrast with the fill sits between a gentle floor and a soft ceiling.
 */
export function edgeColorFor(hex: string, finish: Finish = 'matte'): string {
  const [h, s, l] = toHsl(toRgb(hex));
  const lum = luminance(toRgb(hex));
  const reflective = finish !== 'matte';
  const k = reflective ? 0.5 : 1;
  const [shift, keep] =
    lum > LIGHT_LUMINANCE ? [-0.35, 0.6] : lum < DARK_LUMINANCE ? [0.3, 0.75] : [-0.2, 0.9];
  const sat = s * (1 - (1 - keep) * k);
  const lightness = (delta: number) => Math.min(0.95, Math.max(MIN_LIGHTNESS, l + delta));
  const edge = (delta: number) => toHex(h, sat, lightness(delta));

  const target = shift * k;
  let delta = target;
  const floor = reflective ? MIN_CONTRAST_REFLECTIVE : MIN_CONTRAST;
  // Push further (same direction) until legible, pull back if it turned into an outline.
  for (let i = 0; i < 40 && contrastRatio(edge(delta), hex) < floor; i++) delta += Math.sign(shift) * 0.02;
  for (let i = 0; i < 40 && contrastRatio(edge(delta), hex) > MAX_CONTRAST; i++)
    delta -= Math.sign(shift) * 0.02;
  return edge(delta);
}
