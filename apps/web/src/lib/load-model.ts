import { BufferGeometry, Float32BufferAttribute, type Mesh, type Object3D, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { MAX_SLOTS } from './demo-filaments.ts';
import { read3mf } from './read-3mf.ts';

/*
 * Reads a model the visitor dropped on the plate, entirely in the browser: nothing is uploaded.
 * The result is a triangle soup in millimetres, Z up (the slicer's convention), centred on the
 * plate origin in X/Y and resting on Z = 0, with its bounding size and enclosed volume, split into
 * parts by AMS slot: one slot for STL and OBJ, one per assigned or painted extruder for a slicer's 3MF.
 */

/** 100 MB, the same limit the upload will enforce. */
export const MAX_MODEL_BYTES = 104_857_600;

export const MODEL_FORMATS = ['stl', '3mf', 'obj'] as const;
export type ModelFormat = (typeof MODEL_FORMATS)[number];

export type ModelLoadErrorCode =
  | 'unsupported-format'
  | 'too-large'
  | 'parse-failed'
  | 'empty-geometry'
  | 'too-many-colors';

export class ModelLoadError extends Error {
  readonly code: ModelLoadErrorCode;

  constructor(code: ModelLoadErrorCode, options?: { cause?: unknown }) {
    super(`Model could not be loaded: ${code}`, options);
    this.name = 'ModelLoadError';
    this.code = code;
  }
}

/** The triangles printed from one AMS slot. */
export interface LoadedPart {
  geometry: BufferGeometry;
  /** 0-based slot index. */
  slot: number;
}

export interface LoadedModel {
  name: string;
  /** The whole model (every part); the same object as the only part's geometry for one slot. */
  geometry: BufferGeometry;
  /** Bounding size along X, Y, Z in millimetres. */
  sizeMm: [number, number, number];
  volumeMm3: number;
  /** One part per slot, in slot order. */
  parts: LoadedPart[];
  /** Filament colours the model prints with: 1 for STL/OBJ, at most MAX_SLOTS. */
  slotCount: number;
  /** The file's own colour per slot (`#rrggbb`), where its slicer project names one. */
  slotColors: (string | undefined)[];
  /**
   * The file's per-triangle painting was too detailed to draw in full, so each painted triangle
   * shows its majority colour whole.
   */
  paintSimplified: boolean;
}

export type LoadPhase = 'read' | 'parse';

export interface LoadModelOptions {
  /** Overall progress in [0, 1]: reading fills most of it, parsing the rest, 1 when done. */
  onProgress?: (fraction: number, phase: LoadPhase) => void;
}

/** Share of the progress that reading the file takes; parsing is the remainder. */
const READ_SHARE = 0.9;
/** Above this size parsing takes long enough that the "parsing" state should paint first. */
const YIELD_BEFORE_PARSE_BYTES = 4 * 1024 * 1024;

export function modelFormat(name: string): ModelFormat | undefined {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  return (MODEL_FORMATS as readonly string[]).includes(ext) ? (ext as ModelFormat) : undefined;
}

export async function loadModel(file: File, options: LoadModelOptions = {}): Promise<LoadedModel> {
  const { onProgress } = options;
  const format = modelFormat(file.name);
  if (!format) throw new ModelLoadError('unsupported-format');
  if (file.size > MAX_MODEL_BYTES) throw new ModelLoadError('too-large');

  const data = await readFile(file, format === 'obj' ? 'text' : 'buffer', (read) =>
    onProgress?.(read * READ_SHARE, 'read'),
  );
  onProgress?.(READ_SHARE, 'parse');
  if (file.size > YIELD_BEFORE_PARSE_BYTES) await nextPaint();

  let parsed: Parsed;
  try {
    parsed = parse(format, data);
  } catch (error) {
    if (error instanceof ModelLoadError) throw error;
    throw new ModelLoadError('parse-failed', { cause: error });
  }

  const model = measure(file.name, parsed);
  onProgress?.(1, 'parse');
  return model;
}

function readFile(file: File, as: 'buffer' | 'text', onRead: (fraction: number) => void) {
  return new Promise<ArrayBuffer | string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onRead(event.loaded / event.total);
    };
    reader.onload = () => {
      onRead(1);
      resolve(reader.result as ArrayBuffer | string);
    };
    reader.onerror = () => reject(new ModelLoadError('parse-failed', { cause: reader.error }));
    if (as === 'text') reader.readAsText(file);
    else reader.readAsArrayBuffer(file);
  });
}

/** Lets the browser paint once (the "parsing" state) before a long synchronous parse. */
function nextPaint() {
  return new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame !== 'function') return resolve();
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

/** Triangle soups per slot (slot order), before measuring. */
interface Parsed {
  slots: Float32Array[];
  slotColors: (string | undefined)[];
  paintSimplified: boolean;
}

const oneSlot = (positions: Float32Array): Parsed => ({
  slots: [positions],
  slotColors: [undefined],
  paintSimplified: false,
});

function parse(format: ModelFormat, data: ArrayBuffer | string): Parsed {
  switch (format) {
    case 'stl': {
      const parsed = new STLLoader().parse(data as ArrayBuffer);
      const array = parsed.getAttribute('position')?.array;
      parsed.dispose();
      // The loader's own array is used as is when it holds whole triangles (no 100 MB copy).
      return oneSlot(array instanceof Float32Array && array.length % 9 === 0 ? array : concat([array]));
    }
    case '3mf':
      return bySlot(read3mf(data as ArrayBuffer));
    case 'obj':
      return oneSlot(meshPositions(new OBJLoader().parse(data as string)));
  }
}

/**
 * Groups a 3MF's volumes by extruder. Slots follow the extruders in the slicer's order, so the
 * chips read 1, 2, ... as the slicer's filament list does even when extruder 1 is unused.
 */
function bySlot({ volumes, filamentColors, paintSimplified }: ReturnType<typeof read3mf>): Parsed {
  const extruders = [...new Set(volumes.map((v) => v.extruder))].sort((a, b) => a - b);
  if (extruders.length > MAX_SLOTS) throw new ModelLoadError('too-many-colors');
  if (extruders.length === 0) return oneSlot(new Float32Array());
  return {
    slots: extruders.map((extruder) =>
      concat(volumes.filter((v) => v.extruder === extruder).map((v) => v.positions)),
    ),
    slotColors: extruders.map((extruder) => filamentColors[extruder - 1]),
    paintSimplified,
  };
}

/** Every mesh under `root`, in world space, as one non-indexed triangle list. */
function meshPositions(root: Object3D): Float32Array {
  root.updateMatrixWorld(true);
  const parts: ArrayLike<number>[] = [];
  root.traverse((object) => {
    if (!(object as Mesh).isMesh) return;
    const mesh = object as Mesh;
    const flat = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    flat.applyMatrix4(mesh.matrixWorld);
    parts.push(flat.getAttribute('position').array);
    flat.dispose();
    mesh.geometry.dispose();
  });
  return concat(parts);
}

/** Concatenated xyz arrays, each cut to whole triangles. */
function concat(arrays: (ArrayLike<number> | undefined)[]): Float32Array {
  const present = arrays.filter((a): a is ArrayLike<number> => a !== undefined);
  const length = present.reduce((sum, a) => sum + a.length - (a.length % 9), 0);
  const positions = new Float32Array(length);
  let offset = 0;
  for (const array of present) {
    const take = array.length - (array.length % 9);
    if (array instanceof Float32Array) positions.set(array.subarray(0, take), offset);
    else for (let i = 0; i < take; i++) positions[offset + i] = array[i] as number;
    offset += take;
  }
  return positions;
}

function geometryOf(positions: Float32Array): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return geometry;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function measure(name: string, { slots, slotColors, paintSimplified }: Parsed): LoadedModel {
  const geometry = geometryOf(slots.length === 1 ? (slots[0] as Float32Array) : concat(slots));
  const position = geometry.getAttribute('position');
  if (position.count < 3) {
    geometry.dispose();
    throw new ModelLoadError('empty-geometry');
  }

  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const size = box?.getSize(new Vector3());
  if (
    !box ||
    !size ||
    ![size.x, size.y, size.z].every(Number.isFinite) ||
    Math.max(size.x, size.y, size.z) <= 0
  ) {
    geometry.dispose();
    throw new ModelLoadError('empty-geometry');
  }

  // Centre on the plate origin and rest on the bed, as the slicer places a model.
  const center = box.getCenter(new Vector3());
  const [dx, dy, dz] = [-center.x, -center.y, -box.min.z];
  geometry.translate(dx, dy, dz);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  // One slot draws the whole geometry; several slots each get their own, moved the same way.
  const parts: LoadedPart[] =
    slots.length === 1
      ? [{ geometry, slot: 0 }]
      : slots.map((positions, slot) => ({ geometry: geometryOf(positions).translate(dx, dy, dz), slot }));
  for (const part of parts) {
    part.geometry.computeVertexNormals();
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }

  return {
    name,
    geometry,
    sizeMm: [round(size.x), round(size.y), round(size.z)],
    volumeMm3: enclosedVolume(geometry),
    parts,
    slotCount: slots.length,
    slotColors,
    paintSimplified,
  };
}

/** Divergence theorem over the triangles: exact for a closed mesh, an estimate for an open one. */
function enclosedVolume(geometry: BufferGeometry): number {
  const p = geometry.getAttribute('position').array;
  let six = 0;
  for (let i = 0; i + 8 < p.length; i += 9) {
    const ax = p[i] as number;
    const ay = p[i + 1] as number;
    const az = p[i + 2] as number;
    const bx = p[i + 3] as number;
    const by = p[i + 4] as number;
    const bz = p[i + 5] as number;
    const cx = p[i + 6] as number;
    const cy = p[i + 7] as number;
    const cz = p[i + 8] as number;
    six += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return Math.abs(six) / 6;
}
