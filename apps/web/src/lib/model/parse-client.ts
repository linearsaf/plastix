import { BufferAttribute, BufferGeometry } from 'three';
import type { Rotation, Vec3 } from './orient.ts';
import {
  checkModelFile,
  concat,
  type ModelFormat,
  ModelLoadError,
  type ParseMessage,
  type ParsePhase,
  type ParseRequest,
  type RawModel,
} from './parse-core.ts';
import { handleParseRequest } from './parse-handler.ts';

/*
 * The page's side of model parsing. The file goes to a module Web Worker (a File handle is cheap to
 * post); the worker reads, hashes, parses and orients it, and transfers the triangle buffers back,
 * so a 100 MB model never blocks the page and is never copied between threads. Where `Worker` does
 * not exist (tests in jsdom) the same handler runs on the main thread.
 */

export interface ReadModelOptions {
  /** Progress per phase, each in [0, 1]. */
  onProgress?: (fraction: number, phase: ParsePhase) => void;
  /** Also compute the file's sha256. */
  hash?: boolean;
  /** Also compute the auto-orientation of each object and of the whole plate. */
  orient?: boolean;
}

/** The raw soups from the worker (or the fallback), one request per worker. */
export async function readModel(file: File, options: ReadModelOptions = {}): Promise<RawModel> {
  checkModelFile(file);
  const request: ParseRequest = { file, hash: options.hash ?? false, orient: options.orient ?? false };
  const { promise, resolve, reject } = Promise.withResolvers<RawModel>();
  const receive = (message: ParseMessage) => {
    if (message.type === 'progress') options.onProgress?.(message.fraction, message.phase);
    else if (message.type === 'done') resolve(message.model);
    else reject(new ModelLoadError(message.code));
  };

  if (typeof Worker === 'undefined') {
    await handleParseRequest(request, receive);
    return promise;
  }

  const worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<ParseMessage>) => receive(event.data);
  // The worker script itself failed (it could not load, or threw outside the handler).
  worker.onerror = (event) => reject(new ModelLoadError('parse-failed', { cause: event }));
  worker.onmessageerror = (event) => reject(new ModelLoadError('parse-failed', { cause: event }));
  worker.postMessage(request);
  try {
    return await promise;
  } finally {
    worker.terminate();
  }
}

export interface Bounds {
  min: Vec3;
  max: Vec3;
}

export interface ParsedVolume {
  geometry: BufferGeometry;
  extruder: number;
}

export interface ParsedObject {
  /** Every triangle of the object, in file millimetres where the file places it. */
  geometry: BufferGeometry;
  /** Per-extruder volumes for multi-colour preview. */
  volumes?: ParsedVolume[] | undefined;
  bbox: Bounds;
  sizeMm: Vec3;
  /** autoOrient of this object alone ('sxyz' degrees). */
  autoRotation: Rotation;
}

export interface ParsedModel {
  name: string;
  format: ModelFormat;
  sizeBytes: number;
  /** Lowercase hex, as sent with the upload. */
  sha256: string;
  /** One per 3MF build item; one for STL and OBJ. */
  objects: ParsedObject[];
  /** All objects together, as the sandbox lays them on one plate ("bersama"). */
  bbox: Bounds;
  sizeMm: Vec3;
  autoRotation: Rotation;
  /** Bambu/Orca `filament_colour` per extruder (index 0 = extruder 1). */
  filamentColors?: (string | undefined)[] | undefined;
  /** The file asks for more than one filament (painted triangles or several extruders). */
  painted: boolean;
  paintSimplified: boolean;
}

/** Millimetres to 0.001, without -0. */
const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
const vec = (v: { x: number; y: number; z: number }): Vec3 => [round(v.x), round(v.y), round(v.z)];
const sizeOf = ({ min, max }: Bounds): Vec3 => [
  round(max[0] - min[0]),
  round(max[1] - min[1]),
  round(max[2] - min[2]),
];

/**
 * Reads a model for the upload workspace: every object with its geometry, bounds and suggested
 * orientation, plus the file's sha256. Rejects with a ModelLoadError.
 */
export async function parseModel(
  file: File,
  options: Pick<ReadModelOptions, 'onProgress'> = {},
): Promise<ParsedModel> {
  const raw = await readModel(file, { ...options, hash: true, orient: true });
  const objects = raw.objects.map((object, i): ParsedObject => {
    const volumes = object.volumes.map((v) => v.positions);
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new BufferAttribute(volumes.length === 1 ? (volumes[0] as Float32Array) : concat(volumes), 3),
    );
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const box = geometry.boundingBox;
    const bbox = { min: vec(box?.min ?? { x: 0, y: 0, z: 0 }), max: vec(box?.max ?? { x: 0, y: 0, z: 0 }) };
    const parsedVolumes: ParsedVolume[] =
      object.volumes.length === 1
        ? [{ geometry, extruder: object.volumes[0]?.extruder ?? 1 }]
        : object.volumes.map((v) => {
            const g = new BufferGeometry();
            g.setAttribute('position', new BufferAttribute(v.positions, 3));
            return { geometry: g, extruder: v.extruder };
          });
    return {
      geometry,
      volumes: parsedVolumes,
      bbox,
      sizeMm: sizeOf(bbox),
      autoRotation: raw.autoRotations?.[i] ?? [0, 0, 0],
    };
  });
  const bbox: Bounds = {
    min: [0, 1, 2].map((k) => Math.min(...objects.map((o) => o.bbox.min[k] as number))) as Vec3,
    max: [0, 1, 2].map((k) => Math.max(...objects.map((o) => o.bbox.max[k] as number))) as Vec3,
  };
  return {
    name: raw.name,
    format: raw.format,
    sizeBytes: raw.sizeBytes,
    sha256: raw.sha256 ?? '',
    objects,
    bbox,
    sizeMm: sizeOf(bbox),
    autoRotation: raw.autoRotation ?? [0, 0, 0],
    filamentColors: raw.filamentColors,
    painted: raw.painted,
    paintSimplified: raw.paintSimplified,
  };
}
