import { z } from 'zod';

/** Wire format of services/slicer-sandbox (snake_case JSON), mapped to camelCase for the worker. */

const checkStatus = z.enum(['PASS', 'WARN', 'MANUAL_REVIEW', 'REJECT']);
export type CheckStatus = z.output<typeof checkStatus>;

export const healthResponse = z
  .object({ ok: z.literal(true), bambu_version: z.string().min(1), profile_version: z.string().min(1) })
  .transform((r) => ({ bambuVersion: r.bambu_version, profileVersion: r.profile_version }));
export type SlicerHealth = z.output<typeof healthResponse>;

const check = z.object({
  code: z.string(),
  status: checkStatus,
  message: z.string(),
  details: z.record(z.string(), z.unknown()),
});

const part = z
  .object({
    part_index: z.number().int().min(0),
    part_name: z.string(),
    dims_mm: z.tuple([z.number(), z.number(), z.number()]),
    volume_cm3: z.number().nullable(),
    face_count: z.number().int(),
    is_repaired: z.boolean(),
    status: checkStatus,
  })
  .transform((p) => ({
    partIndex: p.part_index,
    partName: p.part_name,
    dimsMm: p.dims_mm,
    volumeCm3: p.volume_cm3,
    faceCount: p.face_count,
    isRepaired: p.is_repaired,
    status: p.status,
  }));

const skipped = z
  .object({ part_index: z.number().int().min(0), status: z.literal('SKIPPED'), reason: z.string() })
  .transform((s) => ({ partIndex: s.part_index, status: s.status, reason: s.reason }));

const sliced = z
  .object({
    part_index: z.number().int().min(0),
    status: z.enum(['PASS', 'MANUAL_REVIEW']),
    weight_grams: z.number().nonnegative().optional(),
    slot_count: z.number().int().min(1).max(4).optional(),
    slot_weights_grams: z.array(z.number().nonnegative()).min(1).max(4).optional(),
    print_time_seconds: z.number().int().nonnegative().optional(),
    filament_meters: z.number().nonnegative().optional(),
    layer_count: z.number().int().nonnegative().optional(),
    slicer_warnings: z.array(z.string()).optional(),
    output_3mf_path: z.string().optional(),
    profile_version: z.string(),
    elapsed_ms: z.number().int().optional(),
    error: z.string().optional(),
  })
  .transform((s) => ({
    partIndex: s.part_index,
    status: s.status,
    weightGrams: s.weight_grams,
    slotCount: s.slot_count,
    slotWeightsGrams: s.slot_weights_grams,
    printTimeSeconds: s.print_time_seconds,
    filamentMeters: s.filament_meters,
    layerCount: s.layer_count,
    slicerWarnings: s.slicer_warnings ?? [],
    output3mfPath: s.output_3mf_path,
    profileVersion: s.profile_version,
    elapsedMs: s.elapsed_ms,
    error: s.error,
  }));

export const assessAndSliceResponse = z
  .object({
    ok: z.literal(true),
    overall_status: checkStatus,
    analysis: z.object({ status: checkStatus, checks: z.array(check), parts: z.array(part) }),
    slices: z.array(z.union([skipped, sliced])),
  })
  .transform((r) => ({ overallStatus: r.overall_status, analysis: r.analysis, slices: r.slices }));
export type AssessAndSliceResult = z.output<typeof assessAndSliceResponse>;
export type SliceOutcomeEntry = AssessAndSliceResult['slices'][number];

export const errorResponse = z.object({ ok: z.literal(false), error: z.string() });

export const makePreviewResponse = z
  .object({
    ok: z.literal(true),
    output_path: z.string().min(1),
    face_count: z.number().int().min(1),
    dims_mm: z.tuple([z.number(), z.number(), z.number()]),
  })
  .transform((r) => ({
    outputPath: r.output_path,
    faceCount: r.face_count,
    dimsMm: r.dims_mm,
  }));
export type MakePreviewResult = z.output<typeof makePreviewResponse>;

export interface MakePreviewInput {
  inputPath: string;
  outputPath: string;
  maxFaces?: number | undefined;
}

export function makePreviewToWire(req: MakePreviewInput) {
  return {
    action: 'make_preview',
    input_path: req.inputPath,
    output_path: req.outputPath,
    ...(req.maxFaces !== undefined ? { max_faces: req.maxFaces } : {}),
  };
}

/** Paths are as the sandbox sees them (see jobs-dir.ts). `timeoutSeconds` is the budget for all parts. */
export interface AssessAndSliceInput {
  inputPath: string;
  outputDir: string;
  nozzleMm: number;
  materialCode: string;
  presetCode: string;
  supportsMultiColor?: boolean | undefined;
  scaleFactor: number;
  rotationDeg: readonly [number, number, number] | null;
  timeoutSeconds: number;
}

export function toWire(req: AssessAndSliceInput) {
  return {
    action: 'assess_and_slice',
    input_path: req.inputPath,
    output_dir: req.outputDir,
    nozzle_mm: req.nozzleMm,
    material: req.materialCode,
    preset: req.presetCode,
    ...(req.supportsMultiColor !== undefined ? { supports_multi_color: req.supportsMultiColor } : {}),
    scale_factor: req.scaleFactor,
    rotation_deg: req.rotationDeg,
    timeout_seconds: req.timeoutSeconds,
  };
}
