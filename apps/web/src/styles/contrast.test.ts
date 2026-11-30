import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type RGB = [number, number, number];

const css = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8');

const rawTokens = new Map<string, string>();
// Only the @theme block defines tokens; surface utilities re-scope or compose them.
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
    ['ink', 'paper', 4.5],
    ['ink', 'raised', 4.5],
    ['ink', 'glacier', 4.5],
    ['ink', 'glacier-top', 4.5],
    ['glacier-ink', 'glacier', 4.5],
    ['glacier-ink', 'glacier-top', 4.5],
    ['slate', 'paper', 4.5],
    ['slate', 'raised', 4.5],
    ['raised', 'slate', 4.5],
    ['ink-soft', 'paper', 4.5],
    ['ink-soft', 'raised', 4.5],
    ['raised', 'racing', 4.5],
    ['raised', 'racing-hover', 4.5],
    ['racing', 'raised', 4.5],
    // Racing red on Polar White (#F1F3F4) is 4.35:1: large display text (H1) and non-text UI marks only.
    ['racing', 'paper', 3],
    ['ok', 'raised', 4.5],
    ['ok-ink', 'glacier', 4.5],
    ['ok-dark', 'stage-dark-center', 4.5],
    ['fail', 'paper', 4.5],
    ['fail', 'raised', 4.5],
    ['fail-dark', 'stage-dark-center', 4.5],
    ['paper', 'stage-dark-center', 4.5],
    ['paper', 'stage-dark-edge', 4.5],
    ['paper', 'stage-dark-badge', 4.5],
    ['glacier', 'stage-dark-center', 4.5],
    // Focus indicator (WCAG 1.4.11, non-text >= 3): the ink ring on each light surface, the glacier ring on the dark stage.
    ['ink', 'paper', 3],
    ['ink', 'raised', 3],
    ['ink', 'glacier', 3],
  ] as const)('%s on %s >= %s', (fg, bg, min) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(min);
  });
});

describe('composite text colours', () => {
  it('raised at 55 % over glacier (the price cell background) keeps ink >= 4.5', () => {
    const glacier = resolve(rawTokens.get('glacier') as string, [0, 0, 0]);
    const cellBg = resolve('color-mix(in srgb, var(--color-raised) 55%, transparent)', glacier);
    const ink = resolve(rawTokens.get('ink') as string, cellBg);
    const [l1, l2] = [luminance(ink), luminance(cellBg)];
    expect((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('focus ring', () => {
  const rule = css.match(/:focus-visible\s*\{([^}]*)\}/)?.[1] ?? '';

  it('the global ring is an ink outline with a glacier halo, not glacier-deep', () => {
    expect(rule).toContain('outline: 2px solid var(--color-ink)');
    expect(rule).toContain('box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-glacier) 55%, transparent)');
    expect(rule).not.toContain('glacier-deep');
  });

  it('the paper tone ring is ink and the dark tone ring stays glacier', () => {
    const tone = readFileSync(join(import.meta.dirname, '../components/ui/tone.ts'), 'utf8');
    expect(tone).toContain("paper: 'focus-visible:outline-ink'");
    expect(tone).toContain("dark: 'focus-visible:outline-glacier'");
  });
});
