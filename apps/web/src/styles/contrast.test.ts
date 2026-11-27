import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type RGB = [number, number, number];

const css = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8');

const rawTokens = new Map<string, string>();
// Only the @theme block defines tokens; surface utilities re-scope them (e.g. paper → white on cobalt).
const themeBlock = css.slice(css.indexOf('@theme'), css.indexOf('}', css.indexOf('@theme')));
for (const m of themeBlock.matchAll(/--color-([a-z-]+):\s*([^;]+);/g)) {
  rawTokens.set(m[1] as string, (m[2] as string).replace(/\s+/g, ' ').trim());
}

function hexToRgb(hex: string): RGB {
  const h = hex.slice(1);
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as RGB;
}

/** Resolve a token to an opaque RGB; `transparent` mixes resolve against `bg`. */
function resolve(value: string, bg: RGB): RGB {
  const v = value.trim();
  if (v.startsWith('#')) return hexToRgb(v);
  const ref = v.match(/^var\(--color-([a-z-]+)\)$/);
  if (ref) return resolve(rawTokens.get(ref[1] as string) as string, bg);
  const mix = v.match(/^color-mix\(in srgb, (.+) (\d+(?:\.\d+)?)%, (.+)\)$/);
  if (mix) {
    const p = Number(mix[2]) / 100;
    const a = resolve(mix[1] as string, bg);
    const b = mix[3] === 'transparent' ? bg : resolve(mix[3] as string, bg);
    return a.map((c, i) => c * p + (b[i] as number) * (1 - p)) as RGB;
  }
  throw new Error(`Cannot resolve ${value}`);
}

function luminance([r, g, b]: RGB): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(fg: string, bgName: string): number {
  const bg = resolve(rawTokens.get(bgName) as string, [0, 0, 0]);
  const l1 = luminance(resolve(rawTokens.get(fg) as string, bg));
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('palette contrast (WCAG)', () => {
  it.each([
    ['ink-soft', 'paper', 4.5],
    ['ink-soft', 'raised', 4.5],
    ['on-dark-soft', 'forest', 4.5],
    ['on-dark-soft', 'plum', 4.5],
    ['forest', 'paper', 4.5],
    ['chartreuse', 'forest', 4.5],
    ['chartreuse', 'plum', 4.5],
    ['plum', 'coral', 4.5],
    ['paper', 'plum', 4.5],
    // cobalt on paper is 4.48:1: non-text / large text only, never small text.
    ['cobalt', 'paper', 3],
  ] as const)('%s on %s >= %s', (fg, bg, min) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(min);
  });
});

describe('composite text colours', () => {
  it('paper at 85 % over plum (the dimension labels\' "mm") >= 4.5', () => {
    const plum = resolve(rawTokens.get('plum') as string, [0, 0, 0]);
    const mixed = resolve('color-mix(in srgb, var(--color-paper) 85%, transparent)', plum);
    const [l1, l2] = [luminance(mixed), luminance(plum)];
    expect((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
