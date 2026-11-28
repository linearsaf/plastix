import { DEMO_FILAMENTS, type DemoFilament, filamentById, MULTICOLOR_MATERIALS } from './demo-filaments.ts';
import type { DemoMaterial } from './demo-quote.ts';

/*
 * Which colour each AMS slot prints in, per material. A model's parts each sit in a slot (from the
 * file's extruder assignment); the visitor picks a sample colour per slot on the plate. Plain data
 * and pure functions: the workbench owns the state, the stage and scene only read it.
 */

export function isMulticolor(material: DemoMaterial): boolean {
  return (MULTICOLOR_MATERIALS as readonly DemoMaterial[]).includes(material);
}

/** Channel `i` (0 = red) of a `#rrggbb` colour, linearised. */
function linear(hex: string, i: number): number {
  const c = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** `#rrggbb` → OKLab, for perceptual colour distance. */
function oklab(hex: string): [number, number, number] {
  const [r, g, b] = [linear(hex, 0), linear(hex, 1), linear(hex, 2)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/**
 * `hex` with its OKLab lightness scaled by `factor`: a face turned away from the light, so the SVG
 * plate shades a model the way the 3D scene's light does (top 1, front 0.86, left 0.72).
 */
export function shade(hex: string, factor: number): string {
  const [L, a, b] = oklab(hex);
  const Ls = L * factor;
  const l = (Ls + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (Ls - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (Ls - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linearRgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const encode = (c: number) => {
    const v = Math.min(1, Math.max(0, c));
    const srgb = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(srgb * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${linearRgb.map(encode).join('')}`;
}

const stock = (material: DemoMaterial) => DEMO_FILAMENTS[material];
const first = (material: DemoMaterial) => stock(material)[0] as DemoFilament;

/** The item whose `colorHex` is closest to `hex` in OKLab space. */
export function nearestByHex<T extends { colorHex: string }>(items: readonly T[], hex: string): T {
  const target = oklab(hex);
  let best = items[0] as T;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const item of items) {
    const [L, a, b] = oklab(item.colorHex);
    const distance = (L - target[0]) ** 2 + (a - target[1]) ** 2 + (b - target[2]) ** 2;
    if (distance < bestDistance) {
      best = item;
      bestDistance = distance;
    }
  }
  return best;
}

/** The material's sample colour closest to `hex` (a file's filament colour or another material's pick). */
export function nearestFilament(material: DemoMaterial, hex: string): DemoFilament {
  const target = oklab(hex);
  let best = first(material);
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const filament of stock(material)) {
    const [L, a, b] = oklab(filament.hex);
    const distance = (L - target[0]) ** 2 + (a - target[1]) ** 2 + (b - target[2]) ** 2;
    if (distance < bestDistance) {
      best = filament;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Starting colours for a model's slots: the nearest sample colour to the file's own colour when it
 * names one, otherwise the material's colours in stock order (one slot → the first colour).
 */
export function defaultSlots(
  material: DemoMaterial,
  slotCount: number,
  wanted: readonly (string | undefined)[] = [],
): string[] {
  const colours = stock(material);
  return Array.from({ length: Math.max(1, slotCount) }, (_, slot) => {
    const hex = wanted[slot];
    return hex ? nearestFilament(material, hex).id : (colours[slot % colours.length] as DemoFilament).id;
  });
}

export interface SlotChoices {
  slotCount: number;
  /**
   * Per slot, the colour asked for: the file's own colour at first, then the visitor's latest pick.
   * A material visited for the first time starts from its nearest sample colours.
   */
  wanted: (string | undefined)[];
  /** Colour id per slot for each material the visitor has used with this model; restored on return. */
  byMaterial: Partial<Record<DemoMaterial, string[]>>;
}

export function createSlotChoices(
  slotCount: number,
  fileColors: readonly (string | undefined)[] = [],
): SlotChoices {
  const count = Math.max(1, slotCount);
  return {
    slotCount: count,
    wanted: Array.from({ length: count }, (_, slot) => fileColors[slot]),
    byMaterial: {},
  };
}

/** Colour id per slot for `material` (all of the model's slots, also for single-colour materials). */
export function slotsFor(choices: SlotChoices, material: DemoMaterial): string[] {
  return choices.byMaterial[material] ?? defaultSlots(material, choices.slotCount, choices.wanted);
}

/** Remember both materials' current colours, so coming back restores them exactly. */
export function switchMaterial(choices: SlotChoices, from: DemoMaterial, to: DemoMaterial): SlotChoices {
  if (from === to) return choices;
  return {
    ...choices,
    byMaterial: {
      ...choices.byMaterial,
      [from]: slotsFor(choices, from),
      [to]: slotsFor(choices, to),
    },
  };
}

export function pickColor(
  choices: SlotChoices,
  material: DemoMaterial,
  slot: number,
  colorId: string,
): SlotChoices {
  const filament = filamentById(colorId);
  if (!filament || !stock(material).includes(filament) || slot < 0 || slot >= choices.slotCount) {
    return choices;
  }
  const slots = [...slotsFor(choices, material)];
  slots[slot] = colorId;
  const wanted = [...choices.wanted];
  wanted[slot] = filament.hex;
  return { ...choices, wanted, byMaterial: { ...choices.byMaterial, [material]: slots } };
}

/** A part as far as `dominantSlot` needs it: its slot and how many vertices its geometry holds. */
export interface SizedPart {
  slot: number;
  geometry: { getAttribute(name: 'position'): { count: number } | undefined };
}

/** The slot with the most triangles (the most detail) (the lowest on a tie): the colour a single-colour print shows. */
export function dominantSlot(parts: readonly SizedPart[]): number {
  const triangles = new Map<number, number>();
  for (const part of parts) {
    const count = (part.geometry.getAttribute('position')?.count ?? 0) / 3;
    triangles.set(part.slot, (triangles.get(part.slot) ?? 0) + count);
  }
  let best = 0;
  let most = -1;
  for (const [slot, count] of [...triangles].sort(([a], [b]) => a - b)) {
    if (count > most) {
      best = slot;
      most = count;
    }
  }
  return best;
}

/**
 * The slots the visitor can set: all of them for PLA/PETG, only the `primary` (dominant) one for
 * single-colour materials.
 */
export function shownSlots(material: DemoMaterial, slots: readonly string[], primary = 0): string[] {
  if (isMulticolor(material)) return [...slots];
  const one = slots[primary] ?? slots[0];
  return one === undefined ? [] : [one];
}

/** The colour a part on `slot` prints in: the `primary` slot's for single-colour materials. */
export function slotColor(
  material: DemoMaterial,
  slots: readonly string[],
  slot: number,
  primary = 0,
): DemoFilament {
  const index = isMulticolor(material) ? slot : primary;
  const filament = filamentById(slots[index] ?? '');
  return filament && stock(material).includes(filament) ? filament : first(material);
}
