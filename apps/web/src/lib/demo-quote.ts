/**
 * Synthetic sample quote for the homepage demo. NOT the M2 pricing formula: the numbers are
 * scaled from one real slice of the homepage sample, `colored-mewtwo.3mf` as the designer shared
 * it, in our slicer sandbox (PLA, Standar, four colours: 633 g, 110 383 s, sliced in 149 s, all
 * six checks passed) and are always shown labelled "Contoh". Real prices come from slicing in M4/M6.
 */

export const DEMO_MATERIALS = ['pla', 'petg', 'abs', 'asa', 'tpu'] as const;
export type DemoMaterial = (typeof DEMO_MATERIALS)[number];

export const DEMO_PRESETS = ['detail', 'standar', 'cepat', 'kuat'] as const;
export type DemoPreset = (typeof DEMO_PRESETS)[number];

export interface DemoQuote {
  weightG: number;
  timeMin: number;
  priceIdr: number;
}

const BASE_WEIGHT_G = 633;
const BASE_TIME_MIN = 1840;

/** g/cm³; the base slice is PLA, so weights scale by density relative to PLA. */
const DENSITY: Record<DemoMaterial, number> = { pla: 1.24, petg: 1.27, abs: 1.04, asa: 1.07, tpu: 1.21 };
/** Machine-time factor: slower volumetric flow for PETG/ABS/ASA, much slower for flexible TPU. */
const MATERIAL_SPEED: Record<DemoMaterial, number> = { pla: 1.0, petg: 1.15, abs: 1.05, asa: 1.05, tpu: 1.8 };
/** Only Kuat (35 % infill) adds filament; layer height alone barely changes weight. */
const PRESET_WEIGHT: Record<DemoPreset, number> = { detail: 1.0, standar: 1.0, cepat: 1.0, kuat: 1.32 };
const PRESET_TIME: Record<DemoPreset, number> = { detail: 1.55, standar: 1.0, cepat: 0.82, kuat: 1.3 };

const FILAMENT_IDR_PER_G = 220;
const MACHINE_IDR_PER_HOUR = 9000;
const BASE_FEE_IDR = 8780;
const ROUND_UP_TO_IDR = 500;

export function demoQuote(material: DemoMaterial, preset: DemoPreset): DemoQuote {
  const weightG = Math.round(BASE_WEIGHT_G * (DENSITY[material] / DENSITY.pla) * PRESET_WEIGHT[preset]);
  const timeMin = Math.round(BASE_TIME_MIN * PRESET_TIME[preset] * MATERIAL_SPEED[material]);
  // timeMin / 60 × 9000, kept in whole rupiah (150 per minute) so no float drift reaches ceil().
  const machineIdr = timeMin * (MACHINE_IDR_PER_HOUR / 60);
  const raw = weightG * FILAMENT_IDR_PER_G + machineIdr + BASE_FEE_IDR;
  const priceIdr = Math.ceil(raw / ROUND_UP_TO_IDR) * ROUND_UP_TO_IDR;
  return { weightG, timeMin, priceIdr };
}
