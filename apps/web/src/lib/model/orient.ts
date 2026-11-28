import { type BufferGeometry, Euler, Matrix4, Quaternion, Triangle, Vector3 } from 'three';
import { ConvexHull, type Face } from 'three/addons/math/ConvexHull.js';

/*
 * Orientation on the bed, in the convention the slicer sandbox applies
 * (services/slicer-sandbox/mesh_analyzer.py `orient`): XYZ Euler angles in degrees, static axes,
 * `trimesh.transformations.euler_matrix(rx, ry, rz, 'sxyz')`, about the file origin, after which
 * the part is moved to rest on the bed (min Z = 0). So the rotation the customer sees is exactly
 * the one the server applies.
 *
 * 'sxyz' rotates about the fixed X axis first, then fixed Y, then fixed Z: R = Rz(rz)·Ry(ry)·Rx(rx).
 * In three.js that matrix is `Euler(rx, ry, rz, 'ZYX')` (three's order names the matrix product
 * left to right), NOT `Euler(…, 'XYZ')`, which would be Rx·Ry·Rz. `rotationMatrix` is the one
 * place that mapping lives; the tests pin it against numbers printed by trimesh.
 */

/** [rx, ry, rz] in degrees, 'sxyz'. */
export type Rotation = [number, number, number];
export type Axis = 'x' | 'y' | 'z';
export type Vec3 = [number, number, number];

const DEG = Math.PI / 180;
const DOWN = new Vector3(0, 0, -1);
/** Hull faces closer than this angle to a group's first face count as one flat side. */
const COPLANAR_COS = Math.cos(0.5 * DEG);
/** Flat sides within 1 % of the largest area are a tie, settled by the smallest turn. */
const AREA_TIE = 0.99;
/**
 * The hull is built from at most this many vertices (an even stride through the mesh, plus the
 * extreme vertex along 13 directions). A 400k-triangle soup (1.2M vertices) is sampled about 1 in 24.
 */
export const MAX_HULL_POINTS = 50_000;

export function rotationMatrix([rx, ry, rz]: Rotation): Matrix4 {
  return new Matrix4().makeRotationFromEuler(new Euler(rx * DEG, ry * DEG, rz * DEG, 'ZYX'));
}

/** Degrees rounded to 0.001°, without -0. */
const clean = (radians: number) => Math.round((radians / DEG) * 1000) / 1000 + 0;

function rotationOf(quaternion: Quaternion): Rotation {
  const euler = new Euler().setFromQuaternion(quaternion, 'ZYX');
  return [clean(euler.x), clean(euler.y), clean(euler.z)];
}

/** The rotation that turns `normal` to face straight down (−Z). */
function faceDown(normal: Vector3): Rotation {
  if (normal.dot(DOWN) > 1 - 1e-12) return [0, 0, 0];
  return rotationOf(new Quaternion().setFromUnitVectors(normal, DOWN));
}

/** Corner indices of triangle `t`, indexed or not. */
function corners(geometry: BufferGeometry, t: number): [number, number, number] {
  const index = geometry.index;
  if (index) return [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)];
  return [t * 3, t * 3 + 1, t * 3 + 2];
}

const triangleCount = (geometry: BufferGeometry) =>
  Math.floor((geometry.index?.count ?? geometry.getAttribute('position').count) / 3);

/** Bounding box of the geometry after `rotation` (before resting it on the bed). */
export function rotatedBounds(geometry: BufferGeometry, rotation: Rotation) {
  const e = rotationMatrix(rotation).elements;
  const p = geometry.getAttribute('position');
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    for (let k = 0; k < 3; k++) {
      const v = (e[k] as number) * x + (e[4 + k] as number) * y + (e[8 + k] as number) * z;
      if (v < (min[k] as number)) min[k] = v;
      if (v > (max[k] as number)) max[k] = v;
    }
  }
  const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  return { min, max, size };
}

/** Directions whose extreme vertices always join the hull sample. */
const EXTREME_DIRECTIONS = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 1, 0],
  [1, -1, 0],
  [1, 0, 1],
  [1, 0, -1],
  [0, 1, 1],
  [0, 1, -1],
  [1, 1, 1],
  [1, 1, -1],
  [1, -1, 1],
  [-1, 1, 1],
] as const;

function hullPoints(geometry: BufferGeometry): Vector3[] {
  const p = geometry.getAttribute('position');
  const stride = Math.max(1, Math.ceil(p.count / MAX_HULL_POINTS));
  const points: Vector3[] = [];
  for (let i = 0; i < p.count; i += stride) points.push(new Vector3(p.getX(i), p.getY(i), p.getZ(i)));
  if (stride > 1) {
    for (const [a, b, c] of EXTREME_DIRECTIONS) {
      let lo = 0;
      let hi = 0;
      let loValue = Infinity;
      let hiValue = -Infinity;
      for (let i = 0; i < p.count; i++) {
        const v = a * p.getX(i) + b * p.getY(i) + c * p.getZ(i);
        if (v < loValue) [loValue, lo] = [v, i];
        if (v > hiValue) [hiValue, hi] = [v, i];
      }
      for (const i of [lo, hi]) points.push(new Vector3(p.getX(i), p.getY(i), p.getZ(i)));
    }
  }
  return points;
}

/** Centre of mass of the solid (divergence theorem); the vertex mean when it encloses nothing. */
function centerOfMass(geometry: BufferGeometry): Vector3 {
  const p = geometry.getAttribute('position');
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const cross = new Vector3();
  const sum = new Vector3();
  let six = 0;
  for (let t = 0, n = triangleCount(geometry); t < n; t++) {
    const [i, j, k] = corners(geometry, t);
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, j);
    c.fromBufferAttribute(p, k);
    const v = a.dot(cross.crossVectors(b, c));
    six += v;
    sum.addScaledVector(a.add(b).add(c), v);
  }
  if (Math.abs(six) > 1e-9) return sum.divideScalar(4 * six);
  const mean = new Vector3();
  for (let i = 0; i < p.count; i++) mean.add(a.fromBufferAttribute(p, i));
  return mean.divideScalar(Math.max(1, p.count));
}

interface FlatSide {
  faces: Face[];
  area: number;
  /** Outward, area-weighted. */
  normal: Vector3;
}

/** Hull triangles merged into flat sides: neighbours across an edge within COPLANAR_COS of the seed. */
function flatSides(faces: Face[]): FlatSide[] {
  const seen = new Set<Face>();
  const sides: FlatSide[] = [];
  for (const seed of faces) {
    if (seen.has(seed)) continue;
    seen.add(seed);
    const side: FlatSide = { faces: [], area: 0, normal: new Vector3() };
    const pending = [seed];
    for (let face = pending.pop(); face; face = pending.pop()) {
      side.faces.push(face);
      side.area += face.area;
      side.normal.addScaledVector(face.normal, face.area);
      let edge = face.edge;
      do {
        const next = edge.twin?.face;
        if (next && !seen.has(next) && next.normal.dot(seed.normal) > COPLANAR_COS) {
          seen.add(next);
          pending.push(next);
        }
        edge = edge.next;
      } while (edge !== face.edge);
    }
    if (side.normal.lengthSq() > 0) {
      side.normal.normalize();
      sides.push(side);
    }
  }
  return sides;
}

/** The centre of mass, dropped onto the side's plane, falls inside the side: it will not tip. */
function isStable(side: FlatSide, center: Vector3): boolean {
  const seed = side.faces[0] as Face;
  const onPlane = center.clone().addScaledVector(side.normal, seed.constant - side.normal.dot(center));
  const triangle = new Triangle();
  const bary = new Vector3();
  return side.faces.some((face) => {
    triangle.set(face.edge.tail().point, face.edge.head().point, face.edge.next.head().point);
    // Projected onto this face's own plane, with a hair of tolerance for points on an edge.
    const point = onPlane.clone().addScaledVector(face.normal, face.constant - face.normal.dot(onPlane));
    return triangle.getBarycoord(point, bary) !== null && Math.min(bary.x, bary.y, bary.z) >= -1e-6;
  });
}

/**
 * The rotation that lays the part on its largest flat side (from its convex hull, so a bowl rests
 * on its rim) on which it is stable: the centre of mass lies above that side. Ties go to the side
 * needing the smallest turn, so a part already lying flat keeps [0, 0, 0].
 */
export function autoOrient(geometry: BufferGeometry): Rotation {
  const points = hullPoints(geometry);
  let faces: Face[];
  try {
    faces = new ConvexHull().setFromPoints(points).faces;
  } catch {
    return [0, 0, 0];
  }
  if (faces.length < 4) return [0, 0, 0];

  const center = centerOfMass(geometry);
  const sides = flatSides(faces);
  const stable = sides.filter((side) => isStable(side, center));
  const candidates = stable.length > 0 ? stable : sides;
  const largest = Math.max(...candidates.map((side) => side.area));
  const best = candidates
    .filter((side) => side.area >= largest * AREA_TIE)
    .reduce((a, b) => (b.normal.dot(DOWN) > a.normal.dot(DOWN) ? b : a));
  return faceDown(best.normal);
}

/** The rotation that puts triangle `faceIndex` face down on the bed; null for a degenerate triangle. */
export function onFace(geometry: BufferGeometry, faceIndex: number): Rotation | null {
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || faceIndex >= triangleCount(geometry))
    throw new RangeError(`No triangle ${faceIndex}`);
  const p = geometry.getAttribute('position');
  const [i, j, k] = corners(geometry, faceIndex);
  const triangle = new Triangle(
    new Vector3().fromBufferAttribute(p, i),
    new Vector3().fromBufferAttribute(p, j),
    new Vector3().fromBufferAttribute(p, k),
  );
  if (triangle.getArea() === 0) return null;
  return faceDown(triangle.getNormal(new Vector3()));
}

const AXES: Record<Axis, Vector3> = {
  x: new Vector3(1, 0, 0),
  y: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1),
};

/** `rotation` followed by a quarter turn about the bed's `axis`. */
export function rotate90(rotation: Rotation, axis: Axis): Rotation {
  const current = new Quaternion().setFromRotationMatrix(rotationMatrix(rotation));
  return rotationOf(new Quaternion().setFromAxisAngle(AXES[axis], 90 * DEG).multiply(current));
}
