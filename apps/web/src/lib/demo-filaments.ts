import type { DemoMaterial } from './demo-quote.ts';

/*
 * Sample filament stock for the homepage demo. A filament's colour is DATA, not a UI token: it is
 * the plastic's real-world colour, and from M3 it comes from `Filament.colorHex` in the database.
 * This is the one source file allowed to hold hex colours (see styles/tokens.test.ts); the UI
 * around these colours still uses the palette tokens. Every list is labelled "contoh" wherever a
 * visitor could mistake it for live stock.
 */

export interface DemoFilament {
  /** Unique across materials, e.g. "pla-hijau". */
  id: string;
  /** The colour as the stock names it. */
  label: string;
  /** sRGB colour of the plastic, `#rrggbb`. */
  hex: string;
  /** See-through filament (PETG Bening): drawn translucent. */
  clear?: boolean;
  /** Surface finish (default matte): silk and metallic catch more light and shift their edge colour less. */
  finish?: 'matte' | 'silk' | 'metallic';
}

/** Materials the AMS may feed in several colours; ABS, ASA and TPU print in one. */
export const MULTICOLOR_MATERIALS = ['pla', 'petg'] as const satisfies readonly DemoMaterial[];

/** AMS slots on the P1S: the most colours one model may use. */
export const MAX_SLOTS = 4;

const BLACK = '#1f1f21';

/**
 * The first colour of each material is its default for a one-colour model. PLA starts with the
 * green the stage has always drawn (the forest/chartreuse mix of the original look).
 */
export const DEMO_FILAMENTS: Record<DemoMaterial, readonly DemoFilament[]> = {
  pla: [
    { id: 'pla-hijau', label: 'Hijau', hex: '#3a894b' },
    { id: 'pla-putih', label: 'Putih', hex: '#f2f1ec' },
    { id: 'pla-hitam', label: 'Hitam', hex: BLACK },
    { id: 'pla-abu', label: 'Abu', hex: '#8e9089' },
    { id: 'pla-merah', label: 'Merah', hex: '#c62f2a' },
    { id: 'pla-oranye', label: 'Oranye', hex: '#f2731f' },
    { id: 'pla-kuning', label: 'Kuning', hex: '#f2c414' },
    { id: 'pla-biru', label: 'Biru', hex: '#1f5fbf' },
    { id: 'pla-silk-emas', label: 'Silk Emas', hex: '#d9ab2e', finish: 'silk' },
    { id: 'pla-metalik-perak', label: 'Metalik Perak', hex: '#b9bcc2', finish: 'metallic' },
  ],
  petg: [
    { id: 'petg-bening', label: 'Bening', hex: '#e3ebe7', clear: true },
    { id: 'petg-putih', label: 'Putih', hex: '#f0f0ec' },
    { id: 'petg-hitam', label: 'Hitam', hex: BLACK },
    { id: 'petg-biru', label: 'Biru', hex: '#2465c9' },
  ],
  abs: [
    { id: 'abs-putih', label: 'Putih', hex: '#efeee9' },
    { id: 'abs-hitam', label: 'Hitam', hex: BLACK },
    { id: 'abs-abu', label: 'Abu', hex: '#8b8d88' },
  ],
  asa: [
    { id: 'asa-putih', label: 'Putih', hex: '#eeede8' },
    { id: 'asa-hitam', label: 'Hitam', hex: BLACK },
  ],
  tpu: [
    { id: 'tpu-merah', label: 'Merah', hex: '#c9372e' },
    { id: 'tpu-hitam', label: 'Hitam', hex: BLACK },
    { id: 'tpu-putih', label: 'Putih', hex: '#f0efea' },
  ],
};

const BY_ID = new Map(
  Object.values(DEMO_FILAMENTS)
    .flat()
    .map((filament) => [filament.id, filament]),
);

export function filamentById(id: string): DemoFilament | undefined {
  return BY_ID.get(id);
}
