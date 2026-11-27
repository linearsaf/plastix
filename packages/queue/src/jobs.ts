import { z } from 'zod';

export const MATERIAL_CODES = ['PLA', 'PETG', 'ABS', 'ASA', 'TPU'] as const;
export const PRESET_CODES = ['detail', 'standar', 'cepat', 'kuat'] as const;
export const NOZZLES_MM = [0.2, 0.4, 0.6, 0.8] as const;

export const sliceJobData = z.object({
  modelFileId: z.uuid(),
  materialCode: z.enum(MATERIAL_CODES),
  presetCode: z.enum(PRESET_CODES),
  nozzleMm: z.union(NOZZLES_MM.map((n) => z.literal(n))),
  /** Scale in basis points: 10000 = 100 %. 10 %–400 %. */
  scaleFactorBp: z.int().min(1_000).max(40_000),
  /** XYZ degrees applied before slicing; null = orientation of the file. */
  rotationDeg: z.tuple([z.number(), z.number(), z.number()]).nullable(),
  source: z.enum(['upload', 'preslice']),
});
export type SliceJobData = z.output<typeof sliceJobData>;

/** Catalog combinations sliced ahead of time (ADR 0003): PLA on every preset, PETG on Standar. */
export const CURATED_PRESLICE: ReadonlyArray<{
  materialCode: SliceJobData['materialCode'];
  presetCode: SliceJobData['presetCode'];
}> = [
  { materialCode: 'PLA', presetCode: 'detail' },
  { materialCode: 'PLA', presetCode: 'standar' },
  { materialCode: 'PLA', presetCode: 'cepat' },
  { materialCode: 'PLA', presetCode: 'kuat' },
  { materialCode: 'PETG', presetCode: 'standar' },
];
