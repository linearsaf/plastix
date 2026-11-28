import { BufferAttribute, BufferGeometry } from 'three';
import { sha256Hex } from './hash.ts';
import { autoOrient, type Rotation } from './orient.ts';
import {
  concat,
  ModelLoadError,
  type ParseMessage,
  type ParseRequest,
  parseBytes,
  type RawModel,
  readBytes,
  transferablesOf,
} from './parse-core.ts';

/** Fewer progress messages: one per this share of the file read. */
const PROGRESS_STEP = 0.01;

/** Wraps a soup without copying it. */
function geometryOf(positions: Float32Array) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  return geometry;
}

/** autoOrient per object, and of all objects together (the "bersama" plate). */
function orientations(model: RawModel): { each: Rotation[]; all: Rotation } {
  const soups = model.objects.map(({ volumes }) =>
    volumes.length === 1 ? (volumes[0]?.positions as Float32Array) : concat(volumes.map((v) => v.positions)),
  );
  const each = soups.map((positions) => autoOrient(geometryOf(positions)));
  const all = soups.length === 1 ? (each[0] as Rotation) : autoOrient(geometryOf(concat(soups)));
  return { each, all };
}

/**
 * Serves one parse request: read the file, hash it if asked, parse it, orient it if asked, and post
 * the result with its triangle buffers transferred (not copied). Runs inside the parse worker; the
 * main-thread fallback calls it directly.
 */
export async function handleParseRequest(
  { file, hash, orient }: ParseRequest,
  post: (message: ParseMessage, transfer: Transferable[]) => void,
): Promise<void> {
  try {
    let reported = 0;
    const data = await readBytes(file, (fraction) => {
      if (fraction < 1 && fraction - reported < PROGRESS_STEP) return;
      reported = fraction;
      post({ type: 'progress', fraction, phase: 'read' }, []);
    });
    post({ type: 'progress', fraction: 0, phase: 'parse' }, []);
    const digest = hash ? await sha256Hex(data) : undefined;
    const model = parseBytes(file, data, digest);
    if (orient) {
      const { each, all } = orientations(model);
      model.autoRotations = each;
      model.autoRotation = all;
    }
    post({ type: 'done', model }, transferablesOf(model));
  } catch (error) {
    post({ type: 'error', code: error instanceof ModelLoadError ? error.code : 'parse-failed' }, []);
  }
}
