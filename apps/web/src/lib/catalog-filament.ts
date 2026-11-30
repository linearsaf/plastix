import type { DemoFilament } from './demo-filaments.ts';
import { DEMO_MATERIALS, type DemoMaterial } from './demo-quote.ts';
import type { ProductFilamentOption } from './server/library.ts';

/** A catalog stock colour as the plate scene draws it. */
export function toDemoFilament(f: ProductFilamentOption): DemoFilament {
  return { id: f.id, label: f.colorName, hex: f.colorHex, clear: f.translucent, finish: f.finish };
}

/** A catalog material code ("PETG") as the plate scene's material; unknown codes print like PLA. */
export function toDemoMaterial(code: string): DemoMaterial {
  const lower = code.toLowerCase();
  return DEMO_MATERIALS.find((m) => m === lower) ?? 'pla';
}
