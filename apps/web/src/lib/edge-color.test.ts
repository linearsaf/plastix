import { describe, expect, it } from 'vitest';
import { DEMO_FILAMENTS } from './demo-filaments.ts';
import { contrastRatio, edgeColorFor } from './edge-color.ts';

const lightness = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
};
const hue = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  const d = Math.max(r, g, b) - Math.min(r, g, b);
  const h =
    Math.max(r, g, b) === r ? ((g - b) / d) % 6 : Math.max(r, g, b) === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

describe('edgeColorFor', () => {
  it('turns white into a darker, hue-tinted grey', () => {
    const edge = edgeColorFor('#f2f1ec');
    expect(lightness(edge)).toBeLessThan(lightness('#f2f1ec') - 0.25);
    expect(lightness(edge)).toBeGreaterThanOrEqual(0.18);
  });

  it('turns black into a lighter grey', () => {
    const edge = edgeColorFor('#1f1f21');
    expect(lightness(edge)).toBeGreaterThan(lightness('#1f1f21') + 0.2);
  });

  it('keeps a saturated mid colour on its own hue', () => {
    const edge = edgeColorFor('#c62f2a');
    expect(Math.abs(hue(edge) - hue('#c62f2a'))).toBeLessThan(6);
    expect(edge).not.toBe('#c62f2a');
  });

  it('shifts silk and metallic finishes less than matte', () => {
    for (const hex of ['#f2f1ec', '#1f1f21', '#f2c414']) {
      const matte = Math.abs(lightness(edgeColorFor(hex, 'matte')) - lightness(hex));
      expect(Math.abs(lightness(edgeColorFor(hex, 'silk')) - lightness(hex))).toBeLessThan(matte);
      expect(Math.abs(lightness(edgeColorFor(hex, 'metallic')) - lightness(hex))).toBeLessThan(matte);
    }
  });

  it('stays legible but never a hard outline, for every sample colour', () => {
    for (const filament of Object.values(DEMO_FILAMENTS).flat()) {
      const ratio = contrastRatio(edgeColorFor(filament.hex, filament.finish), filament.hex);
      expect(ratio, filament.id).toBeGreaterThanOrEqual(1.3);
      expect(ratio, filament.id).toBeLessThanOrEqual(6);
      if (!filament.finish || filament.finish === 'matte')
        expect(ratio, filament.id).toBeGreaterThanOrEqual(1.6);
    }
  });

  it('has a silk and a metallic sample colour', () => {
    const finishes = new Set(DEMO_FILAMENTS.pla.map((f) => f.finish));
    expect(finishes.has('silk')).toBe(true);
    expect(finishes.has('metallic')).toBe(true);
  });
});
