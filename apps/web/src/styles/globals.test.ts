import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8').replace(/\s+/g, ' ');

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
