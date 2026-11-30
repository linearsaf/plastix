import { describe, expect, it } from 'vitest';
import { toDemoFilament, toDemoMaterial } from './catalog-filament.ts';
import type { ProductFilamentOption } from './server/library.ts';

const OPTION: ProductFilamentOption = {
  id: 'f1',
  slug: 'pla-merah-silk',
  colorName: 'Merah Silk',
  colorHex: '#e11d48',
  finish: 'silk',
  translucent: true,
  pricePerKgIdr: 320_000,
};

describe('toDemoFilament', () => {
  it('maps the stock option to the plate scene filament', () => {
    expect(toDemoFilament(OPTION)).toEqual({
      id: 'f1',
      label: 'Merah Silk',
      hex: '#e11d48',
      clear: true,
      finish: 'silk',
    });
  });
});

describe('toDemoMaterial', () => {
  it('lowercases known material codes', () => {
    expect(toDemoMaterial('PETG')).toBe('petg');
    expect(toDemoMaterial('PLA')).toBe('pla');
  });

  it('falls back to pla for unknown codes', () => {
    expect(toDemoMaterial('NYLON')).toBe('pla');
  });
});
