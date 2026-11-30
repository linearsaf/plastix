import { type Box3, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { MAX_SLOTS } from './demo-filaments.ts';
import { readModel } from './model/parse-client.ts';
import { concat, ModelLoadError, type RawModel } from './model/parse-core.ts';

/*
 * Reads a model the visitor dropped on the plate, entirely in the browser: nothing is uploaded.
 * Reading and parsing run in the parse worker (model/parse-client.ts); this module turns the
 * worker's triangle soups into the plate preview: millimetres, Z up (the slicer's convention),
 * centred on the plate origin in X/Y and resting on Z = 0, with its bounding size and enclosed
 * volume, split into parts by AMS slot: one slot for STL and OBJ, one per assigned or painted
 * extruder for a slicer's 3MF.
 */

export {
  MAX_MODEL_BYTES,
  MODEL_FORMATS,
  type ModelFormat,
  ModelLoadError,
  type ModelLoadErrorCode,
  modelFormat,
} from './model/parse-core.ts';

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

export async function loadModel(file: File, options: LoadModelOptions = {}): Promise<LoadedModel> {
  const { onProgress } = options;
  const raw = await readModel(file, {
    onProgress: (fraction, phase) =>
      onProgress?.(phase === 'read' ? fraction * READ_SHARE : READ_SHARE, phase),
  });
  const model = measure(file.name, bySlot(raw));
  onProgress?.(1, 'parse');
  return model;
}

/** Triangle soups per slot (slot order), before measuring. */
interface Parsed {
  slots: Float32Array[];
  slotColors: (string | undefined)[];
  paintSimplified: boolean;
}

/**
 * Groups the volumes of every object by extruder. Slots follow the extruders in the slicer's order,
 * so the chips read 1, 2, ... as the slicer's filament list does even when extruder 1 is unused.
 * STL and OBJ arrive as one volume on extruder 1: one slot, its soup used as is.
 */
function bySlot({ objects, filamentColors, paintSimplified }: RawModel): Parsed {
  const volumes = objects.flatMap((object) => object.volumes);
  const extruders = [...new Set(volumes.map((v) => v.extruder))].sort((a, b) => a - b);
  if (extruders.length > MAX_SLOTS) throw new ModelLoadError('too-many-colors');
  if (extruders.length === 0)
    return { slots: [new Float32Array()], slotColors: [undefined], paintSimplified };
  return {
    slots: extruders.map((extruder) => {
      const own = volumes.filter((v) => v.extruder === extruder).map((v) => v.positions);
      return own.length === 1 ? (own[0] as Float32Array) : concat(own);
    }),
    slotColors: extruders.map((extruder) => filamentColors[extruder - 1]),
    paintSimplified,
  };
}

function geometryOf(positions: Float32Array): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return geometry;
}

/** Rounds to micrometres, the precision the plate reports sizes in. */
export const round = (n: number) => Math.round(n * 1000) / 1000;

/** Translation that centres a box on the plate origin in X/Y and rests it on the bed (Z = 0). */
export function plateOffset(box: Box3): [number, number, number] {
  const center = box.getCenter(new Vector3());
  return [-center.x, -center.y, -box.min.z];
}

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
  const [dx, dy, dz] = plateOffset(box);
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
export function enclosedVolume(geometry: BufferGeometry): number {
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
