import { Color, SRGBColorSpace } from 'three';
import type { DemoFilament } from '@/lib/demo-filaments.ts';
import type { DemoMaterial } from '@/lib/demo-quote.ts';
import { edgeColorFor } from '@/lib/edge-color.ts';

/*
 * The scene's colours, read at runtime from the design tokens in globals.css: no colour literal
 * lives in the scene. Mixes happen in sRGB, as CSS `color-mix(in srgb, …)` does, so the 3D plate
 * matches the SVG fallback drawn with the same mixes. The model itself is drawn in its filament's
 * stock colour, which is data (lib/demo-filaments.ts), not a token.
 */

const TOKENS = ['paper', 'forest', 'plum', 'chartreuse'] as const;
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

export interface FilamentLook {
  color: Color;
  roughness: number;
  metalness: number;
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
  /** Feature edges on an opaque filament, and on a clear one. */
  edge: Color;
  clearEdge: Color;
}

export function readPalette(): ScenePalette {
  const [paper, forest, plum, chartreuse] = TOKENS.map(token) as [Color, Color, Color, Color];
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
    edge: chartreuse,
    clearEdge: paper,
  };
}

/** How each material's surface reads: matte PLA, glossy PETG, satin ABS/ASA, soft TPU. */
const ROUGHNESS: Record<DemoMaterial, number> = { pla: 0.6, petg: 0.2, abs: 0.5, asa: 0.55, tpu: 0.85 };

/**
 * A filament on the plate: its stock colour (data, not a token), the material's sheen, and the
 * adaptive feature edges (same hue, shifted for contrast; paper on a clear filament, which shows the plate through it).
 */
export function filamentLook(
  palette: ScenePalette,
  material: DemoMaterial,
  filament: DemoFilament,
): FilamentLook {
  const finish = filament.finish ?? 'matte';
  return {
    color: new Color(filament.hex),
    roughness:
      finish === 'matte'
        ? ROUGHNESS[material]
        : Math.min(ROUGHNESS[material], finish === 'silk' ? 0.35 : 0.3),
    metalness: finish === 'silk' ? 0.3 : finish === 'metallic' ? 0.6 : 0,
    opacity: filament.clear ? 0.42 : 1,
    edge: filament.clear ? palette.clearEdge : new Color(edgeColorFor(filament.hex, finish)),
    edgeOpacity: filament.clear ? 0.8 : 0.9,
  };
}
