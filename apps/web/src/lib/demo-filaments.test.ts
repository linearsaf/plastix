import { describe, expect, it } from 'vitest';
import { DEMO_FILAMENTS, filamentById, MAX_SLOTS, MULTICOLOR_MATERIALS } from './demo-filaments.ts';
import { DEMO_MATERIALS } from './demo-quote.ts';

const labels = (material: keyof typeof DEMO_FILAMENTS) => DEMO_FILAMENTS[material].map((f) => f.label);

describe('DEMO_FILAMENTS', () => {
  it('stocks every demo material, ASA included', () => {
    expect(DEMO_MATERIALS).toEqual(['pla', 'petg', 'abs', 'asa', 'tpu']);
    expect(Object.keys(DEMO_FILAMENTS).sort()).toEqual([...DEMO_MATERIALS].sort());
  });

  it('carries the agreed sample colours per material', () => {
    expect(labels('pla')).toHaveLength(10);
    expect([...labels('pla')].sort()).toEqual(
      [
        'Abu',
        'Biru',
        'Hijau',
        'Hitam',
        'Kuning',
        'Merah',
        'Oranye',
        'Putih',
        'Silk Emas',
        'Metalik Perak',
      ].sort(),
    );
    expect([...labels('petg')].sort()).toEqual(['Bening', 'Biru', 'Hitam', 'Putih'].sort());
    expect(labels('abs')).toHaveLength(3);
    expect(labels('asa')).toHaveLength(2);
    expect(labels('tpu')).toHaveLength(3);
  });

  it('starts PLA with the green the stage has always shown, and PETG with clear', () => {
    expect(DEMO_FILAMENTS.pla[0]?.label).toBe('Hijau');
    expect(DEMO_FILAMENTS.petg[0]?.label).toBe('Bening');
    expect(DEMO_FILAMENTS.petg[0]?.clear).toBe(true);
  });

  it('gives every colour a unique id and a six-digit sRGB hex', () => {
    const all = Object.values(DEMO_FILAMENTS).flat();
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
    for (const filament of all) {
      expect(filament.hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(filamentById(filament.id)).toBe(filament);
    }
    expect(filamentById('pla-ungu')).toBeUndefined();
  });

  it('allows several colours (AMS, four slots) only for PLA and PETG', () => {
    expect(MULTICOLOR_MATERIALS).toEqual(['pla', 'petg']);
    expect(MAX_SLOTS).toBe(4);
  });
});
