import { Color, SRGBColorSpace } from 'three';
import type { DemoMaterial } from '@/lib/demo-quote.ts';

/*
 * The scene's colours, read at runtime from the design tokens in globals.css: no colour literal
 * lives in the scene. Mixes happen in sRGB, as CSS `color-mix(in srgb, …)` does, so the 3D plate
 * matches the SVG fallback drawn with the same mixes.
 */

const TOKENS = ['paper', 'forest', 'plum', 'chartreuse', 'cobalt', 'coral'] as const;
type Token = (typeof TOKENS)[number];

function token(name: Token): Color {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();
  return new Color(value);
}

/** `color-mix(in srgb, a pct%, b)`. */
export function mixSrgb(a: Color, pct: number, b: Color): Color {
  const ca = a.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
  const cb = b.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
  const k = pct / 100;
  return new Color().setRGB(
    ca.r * k + cb.r * (1 - k),
    ca.g * k + cb.g * (1 - k),
    ca.b * k + cb.b * (1 - k),
    SRGBColorSpace,
  );
}

/** Linear sRGB → OKLab (Björn Ottosson's matrices). */
function toOklab({ r, g, b }: Color): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklab([L, a, b]: [number, number, number]): Color {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  // Three's Color holds linear components, which is what OKLab's matrices take and give.
  return new Color(
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  );
}

/** `color-mix(in oklab, a pct%, b)`. */
export function mixOklab(a: Color, pct: number, b: Color): Color {
  const la = toOklab(a);
  const lb = toOklab(b);
  const k = pct / 100;
  return fromOklab([la[0] * k + lb[0] * (1 - k), la[1] * k + lb[1] * (1 - k), la[2] * k + lb[2] * (1 - k)]);
}

/** `color-mix(in oklch, a pct%, b)`: hue travels the short way round, so greens stay green. */
export function mixOklch(a: Color, pct: number, b: Color): Color {
  const [La, aa, ba] = toOklab(a);
  const [Lb, ab, bb] = toOklab(b);
  const k = pct / 100;
  const Ca = Math.hypot(aa, ba);
  const Cb = Math.hypot(ab, bb);
  const ha = Math.atan2(ba, aa);
  let hb = Math.atan2(bb, ab);
  if (hb - ha > Math.PI) hb -= 2 * Math.PI;
  if (ha - hb > Math.PI) hb += 2 * Math.PI;
  const L = La * k + Lb * (1 - k);
  const C = Ca * k + Cb * (1 - k);
  const h = ha * k + hb * (1 - k);
  return fromOklab([L, C * Math.cos(h), C * Math.sin(h)]);
}

export interface FilamentLook {
  color: Color;
  roughness: number;
  opacity: number;
  edge: Color;
  edgeOpacity: number;
}

export interface ScenePalette {
  plateTop: Color;
  wallLeft: Color;
  wallFront: Color;
  label: Color;
  rim: Color;
  printable: Color;
  grid: Color;
  margin: Color;
  dimension: Color;
  shadow: Color;
  light: Color;
  filament: Record<DemoMaterial, FilamentLook>;
}

export function readPalette(): ScenePalette {
  const [paper, forest, plum, chartreuse, , coral] = TOKENS.map(token) as [
    Color,
    Color,
    Color,
    Color,
    Color,
    Color,
  ];
  const plateTop = mixSrgb(forest, 38, plum);
  return {
    plateTop,
    wallLeft: mixSrgb(forest, 58, plum),
    wallFront: mixSrgb(forest, 24, plum),
    label: mixSrgb(paper, 9, plateTop),
    rim: paper,
    printable: paper,
    // drei's Grid draws lines at 75 % alpha: this tint lands on the fallback's paper 14 % over the plate.
    grid: mixSrgb(paper, 18.7, plateTop),
    margin: chartreuse,
    dimension: chartreuse,
    // A shadow is the one place a darker shade than the palette is allowed: forest, deepened.
    shadow: forest.clone().multiplyScalar(0.3),
    light: paper,
    filament: {
      pla: {
        // The fallback's lit top face; the scene's light steps the front and left faces down from it.
        color: mixOklch(forest, 56, chartreuse),
        roughness: 0.6,
        opacity: 1,
        edge: chartreuse,
        edgeOpacity: 0.9,
      },
      petg: { color: paper, roughness: 0.2, opacity: 0.42, edge: paper, edgeOpacity: 0.8 },
      abs: {
        color: mixOklab(plum, 52, paper),
        roughness: 0.5,
        opacity: 1,
        edge: chartreuse,
        edgeOpacity: 0.9,
      },
      tpu: {
        color: mixOklab(coral, 72, paper),
        roughness: 0.85,
        opacity: 1,
        edge: chartreuse,
        edgeOpacity: 0.9,
      },
    },
  };
}
