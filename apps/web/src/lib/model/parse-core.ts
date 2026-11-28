import type { Mesh, Object3D } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import type { Rotation } from './orient.ts';
import { read3mf } from './read-3mf.ts';

/*
 * The part of model loading that runs in the parse worker (or on the main thread when there is no
 * Worker): bytes in, triangle soups out. No DOM: STLLoader and OBJLoader only need TextDecoder,
 * and the 3MF reader brings its own XML parser. Soups stay in file millimetres, Z up, where the
 * file places them (a 3MF's build transforms applied); centring is the caller's business.
 */

/** 100 MB, the same limit the upload enforces. */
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

export function modelFormat(name: string): ModelFormat | undefined {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  return (MODEL_FORMATS as readonly string[]).includes(ext) ? (ext as ModelFormat) : undefined;
}

/** The format, or the reason the file is refused before anything is read. */
export function checkModelFile(file: { name: string; size: number }): ModelFormat {
  const format = modelFormat(file.name);
  if (!format) throw new ModelLoadError('unsupported-format');
  if (file.size > MAX_MODEL_BYTES) throw new ModelLoadError('too-large');
  return format;
}

/** Triangles printed with one filament: xyz × 3 per triangle. */
export interface RawVolume {
  positions: Float32Array;
  /** 1-based, as slicers number filaments. */
  extruder: number;
}

/** One object on the plate: a 3MF build item, or the whole STL/OBJ. */
export interface RawObject {
  volumes: RawVolume[];
}

export interface RawModel {
  name: string;
  format: ModelFormat;
  sizeBytes: number;
  /** Lowercase hex of the file bytes, when asked for. */
  sha256: string | undefined;
  objects: RawObject[];
  /** Bambu/Orca `filament_colour` per extruder (index 0 = extruder 1). */
  filamentColors: (string | undefined)[];
  paintSimplified: boolean;
  /**
   * The file asks for more than one filament: painted triangles, or parts assigned to different
   * extruders. M6 prices one colour, so the workspace says so.
   */
  painted: boolean;
  /** autoOrient per object, when asked for. */
  autoRotations?: Rotation[];
  /** autoOrient of every object together (one plate), when asked for. */
  autoRotation?: Rotation;
}

export type ParsePhase = 'read' | 'parse';

export interface ParseRequest {
  file: File;
  hash: boolean;
  orient: boolean;
}

export type ParseMessage =
  | { type: 'progress'; fraction: number; phase: ParsePhase }
  | { type: 'done'; model: RawModel }
  | { type: 'error'; code: ModelLoadErrorCode };

/** Reads the whole file into one buffer, reporting the fraction read. */
export async function readBytes(file: Blob, onRead?: (fraction: number) => void): Promise<ArrayBuffer> {
  if (typeof file.stream !== 'function') {
    const buffer = await file.arrayBuffer();
    onRead?.(1);
    return buffer;
  }
  // One allocation of the final size; chunks are copied in as they arrive.
  const bytes = new Uint8Array(file.size);
  const reader = file.stream().getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > bytes.length) throw new ModelLoadError('parse-failed');
    bytes.set(value, at);
    at += value.length;
    if (bytes.length > 0) onRead?.(at / bytes.length);
  }
  onRead?.(1);
  return at === bytes.length ? bytes.buffer : bytes.slice(0, at).buffer;
}

/** Parses the bytes of a model file; any failure is a ModelLoadError. */
export function parseBytes(
  file: { name: string; size: number },
  data: ArrayBuffer,
  sha256?: string,
): RawModel {
  const format = checkModelFile(file);
  let parsed: Omit<RawModel, 'name' | 'format' | 'sizeBytes' | 'sha256'>;
  try {
    parsed = parseFormat(format, data);
  } catch (error) {
    if (error instanceof ModelLoadError) throw error;
    throw new ModelLoadError('parse-failed', { cause: error });
  }
  const triangles = parsed.objects.reduce(
    (sum, o) => sum + o.volumes.reduce((n, v) => n + v.positions.length / 9, 0),
    0,
  );
  if (triangles < 1) throw new ModelLoadError('empty-geometry');
  return { name: file.name, format, sizeBytes: data.byteLength, sha256, ...parsed };
}

const single = (positions: Float32Array) => ({
  objects: [{ volumes: [{ positions, extruder: 1 }] }],
  filamentColors: [undefined],
  paintSimplified: false,
  painted: false,
});

function parseFormat(format: ModelFormat, data: ArrayBuffer) {
  switch (format) {
    case 'stl': {
      const parsed = new STLLoader().parse(data);
      const array = parsed.getAttribute('position')?.array;
      parsed.dispose();
      // The loader's own array is used as is when it holds whole triangles (no 100 MB copy).
      return single(array instanceof Float32Array && array.length % 9 === 0 ? array : concat([array]));
    }
    case '3mf': {
      const contents = read3mf(data);
      const extruders = new Set(contents.volumes.map((v) => v.extruder));
      return {
        objects: contents.objects,
        filamentColors: contents.filamentColors,
        paintSimplified: contents.paintSimplified,
        painted: contents.painted || extruders.size > 1,
      };
    }
    case 'obj':
      return single(meshPositions(new OBJLoader().parse(new TextDecoder().decode(data))));
  }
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
export function concat(arrays: (ArrayLike<number> | undefined)[]): Float32Array {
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

/** The distinct buffers behind a model's soups, to transfer (never copy) across threads. */
export function transferablesOf(model: RawModel): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  for (const object of model.objects)
    for (const volume of object.volumes) buffers.add(volume.positions.buffer as ArrayBuffer);
  return [...buffers];
}
