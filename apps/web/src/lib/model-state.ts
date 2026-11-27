import type { LoadPhase, ModelLoadErrorCode } from './load-model.ts';

/*
 * Plain data about the visitor's model that the stage and the panel share. Type-only imports keep
 * three.js out of the page bundle: the loader itself is fetched when a file arrives.
 */

/** A file being read or parsed. */
export interface ModelLoading {
  name: string;
  /** Overall progress in [0, 1]. */
  progress: number;
  phase: LoadPhase;
}

/** Why the last file could not be put on the plate. */
export interface ModelErrorInfo {
  code: ModelLoadErrorCode;
  name: string;
  /** File size, for the too-large message. */
  bytes?: number;
}

/** Bambu Lab P1S: 256 × 256 mm plate with a 6 mm margin, 256 mm build height. */
export const PLATE_MM = 256;
export const PLATE_MARGIN_MM = 6;
export const BUILD_HEIGHT_MM = 256;

/** Whether a model of this bounding size fits inside the plate margin and under the gantry. */
export function fitsPlate([x, y, z]: readonly [number, number, number]): boolean {
  const usable = PLATE_MM - 2 * PLATE_MARGIN_MM;
  return x <= usable && y <= usable && z <= BUILD_HEIGHT_MM;
}

export const CHECKS = ['fileValid', 'watertight', 'fitsPlate', 'detail', 'material', 'sliced'] as const;
export type Check = (typeof CHECKS)[number];
export type CheckState = 'pass' | 'pending' | 'fail';

/**
 * The six checks as the stage may honestly show them. The sample has been sliced, so all pass. For
 * the visitor's file only what the browser can tell is decided: it parsed, and whether it fits;
 * the rest waits for a real slice.
 */
export function checkStates(sizeMm?: readonly [number, number, number]): Record<Check, CheckState> {
  if (!sizeMm) {
    return {
      fileValid: 'pass',
      watertight: 'pass',
      fitsPlate: 'pass',
      detail: 'pass',
      material: 'pass',
      sliced: 'pass',
    };
  }
  return {
    fileValid: 'pass',
    watertight: 'pending',
    fitsPlate: fitsPlate(sizeMm) ? 'pass' : 'fail',
    detail: 'pending',
    material: 'pending',
    sliced: 'pending',
  };
}

/** Millimetres the way the stage and panel print them: at most one decimal. */
export const MM_FORMAT = { maximumFractionDigits: 1 } as const;

/** Binary megabytes with one decimal, so the 104857600-byte limit reads as "100 MB". */
export function megabytes(bytes: number): number {
  return Math.round((bytes / 1048576) * 10) / 10;
}
