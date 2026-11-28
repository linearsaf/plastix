/*
 * A model whose size suggests the file was saved in another unit. The thresholds and suggested
 * scales are the slicer sandbox's `unit_suspect` check (services/slicer-sandbox/mesh_analyzer.py
 * check_units): keep the two in step.
 */

export interface UnitSuspicion {
  kind: 'small' | 'large';
  /** Scale factors to offer: ×10 (cm) and ×25.4 (inch) for small, ×0.1 for large. */
  suggestions: number[];
}

/** Largest dimension below this (mm): probably centimetres or inches. */
export const SMALL_MM = 5;
/** Largest dimension above this (mm): probably microns or tenths of a millimetre. */
export const LARGE_MM = 1000;

export function unitSuspicion(sizeMm: readonly [number, number, number]): UnitSuspicion | null {
  const largest = Math.max(...sizeMm);
  if (largest < SMALL_MM) return { kind: 'small', suggestions: [10, 25.4] };
  if (largest > LARGE_MM) return { kind: 'large', suggestions: [0.1] };
  return null;
}
