import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const srcDir = join(import.meta.dirname, '..');
const css = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8');
const HEX = /#[0-9a-f]{3,8}\b/gi;
const HAS_HEX = /#[0-9a-f]{3,8}\b/i;
/** The one source file allowed to hold hex colours: the sample filament stock. */
const FILAMENT_DATA = join(srcDir, 'lib', 'demo-filaments.ts');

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
        '#e6e6e2',
        '#f1f1ee',
        '#13382c',
        '#3b232e',
        '#c4f000',
        '#0055ff',
        '#f26a5a',
        '#757575',
        '#4d4d4d',
      ]),
    );
  });

  it('no hex literals in source files outside globals.css, except the filament stock data', () => {
    const files = walk(srcDir).filter(
      (f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith('.d.ts'),
    );
    const filesWithHex = files.filter((f) => HAS_HEX.test(readFileSync(f, 'utf8')));
    // Filament colours are stock data (later Filament.colorHex from the database), not UI tokens.
    expect(filesWithHex).toEqual([FILAMENT_DATA]);
  });

  it('zeroes animation and transition under prefers-reduced-motion', () => {
    const block = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(block).toMatch(/animation-duration:\s*0(\.\d+)?ms/);
    expect(block).toMatch(/transition-duration:\s*0(\.\d+)?ms/);
  });
});
