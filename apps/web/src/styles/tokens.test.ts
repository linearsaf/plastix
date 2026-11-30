import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEME_COLOR } from '../lib/theme-color.ts';

const srcDir = join(import.meta.dirname, '..');
const css = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8');
const HEX = /#[0-9a-f]{3,8}\b/gi;
const HAS_HEX = /#[0-9a-f]{3,8}\b/i;
/** The one source file allowed to hold hex colours: the sample filament stock. */
const FILAMENT_DATA = join(srcDir, 'lib', 'demo-filaments.ts');
/** The browser theme colour: a meta tag cannot use CSS variables, so it mirrors --color-paper. */
const THEME_COLOR_FILE = join(srcDir, 'lib', 'theme-color.ts');
/** The homepage sample's own filament colours, copied from its 3MF (file data, like the stock). */
const SAMPLE_FILE = join(srcDir, 'lib', 'home-sample.ts');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe('design tokens', () => {
  it('globals.css contains exactly the pinned palette hex literals', () => {
    const hexes = (css.match(HEX) ?? []).map((h) => h.toLowerCase());
    expect(new Set(hexes)).toEqual(
      new Set([
        '#f1f3f4',
        '#ffffff',
        '#9cc6e0',
        '#a9cfe6',
        '#86b6d4',
        '#84b5d4',
        '#243b4b',
        '#e4002b',
        '#c40025',
        '#181c20',
        '#4f6f85',
        '#576e7f',
        '#8fa3b0',
        '#d6e2ea',
        '#bdd0dc',
        '#12805c',
        '#0c593f',
        '#22c58b',
        '#b91c1c',
        '#f87171',
        '#e7edf0',
        '#232c36',
        '#151b22',
        '#2a3542',
        '#181f27',
        '#2e343e',
        '#f0c77f',
        '#f0c77f',
        '#0b0e12',
      ]),
    );
  });

  it('no hex literals in source files outside globals.css, except the filament stock data', () => {
    const files = walk(srcDir).filter(
      (f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith('.d.ts'),
    );
    const filesWithHex = files.filter((f) => HAS_HEX.test(readFileSync(f, 'utf8')));
    // Filament colours are stock data (later Filament.colorHex from the database), not UI tokens.
    expect(filesWithHex.sort()).toEqual([FILAMENT_DATA, SAMPLE_FILE, THEME_COLOR_FILE].sort());
  });

  it('keeps the theme-color meta value equal to the paper token', () => {
    const paper = css.match(/--color-paper:\s*(#[0-9a-f]{6})/i)?.[1];
    expect(THEME_COLOR.toLowerCase()).toBe(paper?.toLowerCase());
  });

  it('zeroes animation and transition under prefers-reduced-motion', () => {
    const block = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(block).toMatch(/animation-duration:\s*0(\.\d+)?ms/);
    expect(block).toMatch(/transition-duration:\s*0(\.\d+)?ms/);
  });
});
