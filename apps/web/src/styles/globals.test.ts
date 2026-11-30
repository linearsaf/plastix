import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8').replace(/\s+/g, ' ');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** Opening JSX tags (brace-aware, so `>` inside `{…}` does not end the tag). */
function openingTags(src: string): { tag: string; line: number }[] {
  const tags: { tag: string; line: number }[] = [];
  for (let i = 0; i < src.length; i++) {
    if (src[i] !== '<' || !/[A-Za-z]/.test(src[i + 1] ?? '')) continue;
    let depth = 0;
    let j = i + 1;
    for (; j < src.length; j++) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') depth--;
      else if (src[j] === '>' && depth === 0) break;
    }
    tags.push({ tag: src.slice(i, j), line: src.slice(0, i).split('\n').length });
  }
  return tags;
}

describe('squircle radii', () => {
  it('gives every element the same radius in data-squircle (JS fallback) as in its sq-* class', () => {
    const radii: Record<string, number> = {};
    for (const m of css.matchAll(/@utility sq-([a-z]+) \{ border-radius: (\d+)px;/g)) {
      radii[m[1] as string] = Number(m[2]);
    }
    expect(radii).toMatchObject({ panel: 28, tile: 14, control: 12, mark: 10, badge: 8, swatch: 7 });

    const mismatches: string[] = [];
    // The surfaces of the home/library/product audit; cart, checkout and orders are not covered yet.
    const files = ['home', 'library', 'stage', 'ui', 'shell']
      .flatMap((dir) => walk(join(import.meta.dirname, '..', 'components', dir)))
      .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'));
    for (const file of files) {
      for (const { tag, line } of openingTags(readFileSync(file, 'utf8'))) {
        const data = tag.match(/data-squircle=\{(\d+)\}/)?.[1];
        if (!data) continue;
        for (const [, name] of tag.matchAll(/\bsq-([a-z]+)\b/g)) {
          const radius = radii[name as string];
          if (radius !== undefined && radius !== Number(data)) {
            mismatches.push(`${file}:${line} sq-${name} (${radius}) vs data-squircle=${data}`);
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe('globals.css', () => {
  it('pads the body clear of a landscape notch (viewport-fit=cover)', () => {
    expect(css).toMatch(
      /body \{[^}]*padding-inline: env\(safe-area-inset-left, 0px\) env\(safe-area-inset-right, 0px\);/,
    );
  });

  it('draws focus rings inside squircles clipped by the JS fallback, children included', () => {
    expect(css).toContain(
      '[data-squircle-fallback] [data-squircle]:focus-visible, [data-squircle-fallback] [data-squircle]:not(.focus-frame) > :focus-visible { outline-offset: -3px;',
    );
  });

  it('has a focus-frame utility that paints the ring inside a clipping frame', () => {
    expect(css).toMatch(
      /@utility focus-frame \{ &:has\(> :focus-visible\)::after \{[^}]*outline-offset: -3px;/,
    );
  });
});
