import type { ParsedModel } from './parse-client.ts';

/*
 * The "pisah" mode for a multi-object 3MF: each object becomes its own upload, a binary STL in
 * millimetres at its own origin: moved so its bounding box starts at [0, 0, 0], as the sandbox
 * rests a part on the bed (orientation unchanged). Binary STL: an 80-byte header, a uint32 triangle count, then per triangle a
 * float32 normal, three float32 vertices and a uint16 attribute count, little-endian.
 */

const HEADER_BYTES = 80;
const TRIANGLE_BYTES = 50;

/** Lowest x, y, z over the vertices. */
function minCorner(positions: ArrayLike<number>): [number, number, number] {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  for (let i = 0; i + 2 < positions.length; i += 3)
    for (let k = 0; k < 3; k++) min[k] = Math.min(min[k] as number, positions[i + k] as number);
  return min.every(Number.isFinite) ? min : [0, 0, 0];
}

function binaryStl(positions: ArrayLike<number>): ArrayBuffer {
  const triangles = Math.floor(positions.length / 9);
  const origin = minCorner(positions);
  const buffer = new ArrayBuffer(HEADER_BYTES + 4 + triangles * TRIANGLE_BYTES);
  const view = new DataView(buffer);
  new Uint8Array(buffer, 0, HEADER_BYTES).set(new TextEncoder().encode('plastix split object'));
  view.setUint32(HEADER_BYTES, triangles, true);
  let at = HEADER_BYTES + 4;
  for (let t = 0; t < triangles; t++) {
    const p = (i: number) => positions[t * 9 + i] as number;
    const ux = p(3) - p(0);
    const uy = p(4) - p(1);
    const uz = p(5) - p(2);
    const vx = p(6) - p(0);
    const vy = p(7) - p(1);
    const vz = p(8) - p(2);
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (length > 0) [nx, ny, nz] = [nx / length + 0, ny / length + 0, nz / length + 0];
    for (const n of [nx, ny, nz]) {
      view.setFloat32(at, n, true);
      at += 4;
    }
    for (let i = 0; i < 9; i++) {
      view.setFloat32(at, p(i) - (origin[i % 3] as number) + 0, true);
      at += 4;
    }
    view.setUint16(at, 0, true);
    at += 2;
  }
  return buffer;
}

/** One binary STL per object, named `<base>-<n>.stl` (n from 1). */
export function splitObjects(parsed: Pick<ParsedModel, 'name' | 'objects'>): File[] {
  const dot = parsed.name.lastIndexOf('.');
  const base = dot > 0 ? parsed.name.slice(0, dot) : parsed.name;
  return parsed.objects.map(
    (object, i) =>
      new File([binaryStl(object.geometry.getAttribute('position').array)], `${base}-${i + 1}.stl`, {
        type: 'model/stl',
      }),
  );
}
