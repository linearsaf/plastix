import { describe, expect, it } from 'vitest';
import { DEMO_FILAMENTS } from './demo-filaments.ts';
import {
  createSlotChoices,
  defaultSlots,
  dominantSlot,
  isMulticolor,
  nearestFilament,
  pickColor,
  shownSlots,
  slotColor,
  slotsFor,
  switchMaterial,
} from './model-colors.ts';

const id = (material: keyof typeof DEMO_FILAMENTS, label: string) => {
  const found = DEMO_FILAMENTS[material].find((f) => f.label === label);
  if (!found) throw new Error(`no ${label} in ${material}`);
  return found.id;
};
const hex = (material: keyof typeof DEMO_FILAMENTS, label: string) =>
  DEMO_FILAMENTS[material].find((f) => f.label === label)?.hex as string;

describe('model colours', () => {
  it('knows which materials print in several colours', () => {
    expect(isMulticolor('pla')).toBe(true);
    expect(isMulticolor('petg')).toBe(true);
    expect(isMulticolor('abs')).toBe(false);
    expect(isMulticolor('asa')).toBe(false);
    expect(isMulticolor('tpu')).toBe(false);
  });

  it('maps a file colour to the nearest sample colour of the material', () => {
    // Bambu's own swatches from the .tmp test files: black, near-black, orange, pure green.
    expect(nearestFilament('pla', hex('pla', 'Hitam')).label).toBe('Hitam');
    expect(nearestFilament('pla', hex('pla', 'Kuning')).label).toBe('Kuning');
    expect(nearestFilament('pla', DEMO_FILAMENTS.pla[0]?.hex as string).label).toBe('Hijau');
    expect(nearestFilament('petg', hex('pla', 'Merah')).label).not.toBe('Bening');
  });

  it('gives an STL one slot in the material’s first colour', () => {
    expect(defaultSlots('pla', 1)).toEqual([id('pla', 'Hijau')]);
    expect(defaultSlots('petg', 1)).toEqual([id('petg', 'Bening')]);
  });

  it('starts a multi-slot model from the file’s own colours, matched per material', () => {
    const hints = [hex('pla', 'Hitam'), hex('pla', 'Kuning')];
    expect(defaultSlots('pla', 2, hints)).toEqual([id('pla', 'Hitam'), id('pla', 'Kuning')]);
    // Slots without a hint take distinct colours in stock order.
    expect(defaultSlots('pla', 3, [undefined, undefined, undefined])).toEqual(
      DEMO_FILAMENTS.pla.slice(0, 3).map((f) => f.id),
    );
  });

  it('maps every part to its slot’s colour', () => {
    const slots = [id('pla', 'Hijau'), id('pla', 'Putih')];
    expect(slotColor('pla', slots, 0).label).toBe('Hijau');
    expect(slotColor('pla', slots, 1).label).toBe('Putih');
    expect(shownSlots('pla', slots)).toEqual(slots);
  });

  it('collapses to one slot for ABS: every part prints in slot 1’s colour', () => {
    const slots = [id('abs', 'Hitam'), id('abs', 'Putih')];
    expect(shownSlots('abs', slots)).toEqual([id('abs', 'Hitam')]);
    expect(slotColor('abs', slots, 1).label).toBe('Hitam');
  });

  it('prints a single-colour material in the dominant slot’s colour', () => {
    const slots = [id('abs', 'Hitam'), id('abs', 'Putih')];
    expect(slotColor('abs', slots, 0, 1).label).toBe('Putih');
    expect(slotColor('abs', slots, 1, 1).label).toBe('Putih');
    expect(shownSlots('abs', slots, 1)).toEqual([id('abs', 'Putih')]);
    // Multi-colour materials ignore it: each part keeps its own slot.
    expect(slotColor('pla', [id('pla', 'Hijau'), id('pla', 'Putih')], 0, 1).label).toBe('Hijau');
  });

  it('picks the slot with the most triangles as dominant, the lowest slot on a tie', () => {
    const part = (slot: number, triangles: number) => ({
      slot,
      geometry: { getAttribute: () => ({ count: triangles * 3 }) },
    });
    expect(dominantSlot([part(0, 10), part(1, 40), part(2, 5)])).toBe(1);
    expect(dominantSlot([part(0, 20), part(1, 20)])).toBe(0);
    expect(dominantSlot([part(0, 3), part(0, 3), part(1, 5)])).toBe(0);
    expect(dominantSlot([])).toBe(0);
  });

  it('remembers each material’s choices, so leaving ABS restores the PLA slots', () => {
    let choices = createSlotChoices(2, [hex('pla', 'Hijau'), hex('pla', 'Putih')]);
    choices = pickColor(choices, 'pla', 1, id('pla', 'Oranye'));
    expect(slotsFor(choices, 'pla')).toEqual([id('pla', 'Hijau'), id('pla', 'Oranye')]);

    choices = switchMaterial(choices, 'pla', 'abs');
    expect(shownSlots('abs', slotsFor(choices, 'abs'))).toHaveLength(1);
    choices = pickColor(choices, 'abs', 0, id('abs', 'Hitam'));

    choices = switchMaterial(choices, 'abs', 'pla');
    expect(slotsFor(choices, 'pla')).toEqual([id('pla', 'Hijau'), id('pla', 'Oranye')]);
  });

  it('carries a picked colour to a material visited for the first time', () => {
    let choices = createSlotChoices(1);
    choices = pickColor(choices, 'pla', 0, id('pla', 'Hitam'));
    choices = switchMaterial(choices, 'pla', 'petg');
    expect(slotsFor(choices, 'petg')).toEqual([id('petg', 'Hitam')]);
  });

  it('ignores a colour id that does not belong to the material', () => {
    const choices = pickColor(createSlotChoices(1), 'pla', 0, id('petg', 'Bening'));
    expect(slotsFor(choices, 'pla')).toEqual([id('pla', 'Hijau')]);
  });
});
