import { BufferGeometry, Euler, Float32BufferAttribute, Matrix4, SphereGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { autoOrient, onFace, type Rotation, rotate90, rotatedBounds, rotationMatrix } from './orient.ts';
import { boxTriangles, pyramidTriangles, soup, type Vec3 } from './shapes.fixture.ts';

const geometryOf = (positions: Float32Array) => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return geometry;
};

const DEG = Math.PI / 180;

/** The shape as the file would hold it after an arbitrary sxyz rotation. */
const turned = (positions: Float32Array, rotation: Rotation) =>
  geometryOf(positions).applyMatrix4(rotationMatrix(rotation));

const sorted = (v: Vec3) => [...v].sort((a, b) => a - b);

describe('rotationMatrix (trimesh euler_matrix sxyz)', () => {
  it('matches trimesh.transformations.euler_matrix(30°, 45°, 60°, "sxyz")', () => {
    // Printed by the slicer sandbox image (trimesh): np.round(m[:3, :3], 6).
    const trimesh = [
      [0.353553, -0.573223, 0.739199],
      [0.612372, 0.739199, 0.28033],
      [-0.707107, 0.353553, 0.612372],
    ];
    const e = rotationMatrix([30, 45, 60]).elements; // column-major
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++)
        expect(e[col * 4 + row]).toBeCloseTo(trimesh[row]?.[col] as number, 5);
  });

  it('is three.js Euler order ZYX with the same angles, and gives trimesh’s box extents', () => {
    const viaEuler = new Matrix4().makeRotationFromEuler(new Euler(30 * DEG, 45 * DEG, 60 * DEG, 'ZYX'));
    expect(rotationMatrix([30, 45, 60]).equals(viaEuler)).toBe(true);

    const box = soup(boxTriangles([-15, -10, -5], [15, 10, 5]));
    // trimesh.creation.box([30, 20, 10]) after the same rotation: extents [29.4631, 35.9585, 34.408].
    const { size } = rotatedBounds(geometryOf(box), [30, 45, 60]);
    expect(size[0]).toBeCloseTo(29.4631, 3);
    expect(size[1]).toBeCloseTo(35.9585, 3);
    expect(size[2]).toBeCloseTo(34.408, 3);
  });
});

describe('autoOrient', () => {
  it('lays a box tilted 45° onto its largest side, so its height is the smallest side', () => {
    const box = soup(boxTriangles([0, 0, 0], [30, 20, 10]));
    const tilted = turned(box, [45, 0, 0]);
    const rotation = autoOrient(tilted);
    const { size } = rotatedBounds(tilted, rotation);

    expect(size[2]).toBeCloseTo(10, 3);
    expect(sorted(size)).toEqual(sorted([30, 20, 10]).map((n) => expect.closeTo(n, 3)));
  });

  it('stands a pyramid on its base, whatever way the file holds it', () => {
    const pyramid = turned(soup(pyramidTriangles(20, 20)), [100, 20, 0]);
    const rotation = autoOrient(pyramid);
    const placed = pyramid.clone().applyMatrix4(rotationMatrix(rotation));
    const p = placed.getAttribute('position');
    const zs = Array.from({ length: p.count }, (_, i) => p.getZ(i));
    const min = Math.min(...zs);
    const max = Math.max(...zs);
    const bottom = new Set(
      Array.from({ length: p.count }, (_, i) => i)
        .filter((i) => Math.abs(p.getZ(i) - min) < 1e-3)
        .map((i) => `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)}`),
    );

    expect(max - min).toBeCloseTo(20, 3);
    expect(bottom.size).toBe(4); // the four base corners touch the bed, not one side face
  });

  it('leaves a cube that already sits flat untouched', () => {
    expect(autoOrient(geometryOf(soup(boxTriangles([0, 0, 0], [10, 10, 10]))))).toEqual([0, 0, 0]);
  });

  it('skips the largest flat side when the part would tip over from it', () => {
    // A thin 200 × 200 sheet whose top (z = 0, 40 000 mm², the largest hull face) is the only thing
    // at that height, and a heavy 50 mm block hanging below and beside it: the centre of mass lies
    // at x ≈ -17.5, outside the sheet, so lying on the sheet's top would tip over.
    const sheet = boxTriangles([0, 0, -0.2], [200, 200, 0]);
    const block = boxTriangles([-50, 75, -70], [0, 125, -20]);
    const part = geometryOf(soup([...sheet, ...block]));
    const rotation = autoOrient(part);
    const up = rotationMatrix(rotation).elements[10] as number; // where +Z (the sheet's top) points: z component

    expect(up).toBeGreaterThan(-0.99);
  });

  it('orients a 400k-triangle mesh quickly', () => {
    const sphere = new SphereGeometry(50, 448, 448).toNonIndexed();
    expect(sphere.getAttribute('position').count / 3).toBeGreaterThan(390_000);
    const started = performance.now();
    const rotation = autoOrient(sphere);
    const elapsed = performance.now() - started;

    expect(rotation.every(Number.isFinite)).toBe(true);
    expect(elapsed).toBeLessThan(4000);
  });
});

describe('onFace', () => {
  it('puts the chosen triangle face down on the bed', () => {
    const box = soup(boxTriangles([0, 0, 0], [30, 20, 10]));
    // Triangles 8 and 9 are the -x side (20 × 10): face 8 down makes the part 30 tall.
    const rotation = onFace(geometryOf(box), 8) as Rotation;
    expect(rotation).not.toBeNull();
    const placed = geometryOf(box).applyMatrix4(rotationMatrix(rotation));
    const p = placed.getAttribute('position');
    const { size, min } = rotatedBounds(geometryOf(box), rotation);

    expect(size[2]).toBeCloseTo(30, 3);
    for (let v = 24; v < 27; v++) expect(p.getZ(v)).toBeCloseTo(min[2], 3);
  });
});

describe('rotate90', () => {
  it('adds a quarter turn about a bed axis on top of the current rotation', () => {
    const box = geometryOf(soup(boxTriangles([0, 0, 0], [30, 20, 10])));
    const once = rotate90([0, 0, 0], 'x');
    const twice = rotate90(once, 'z');

    expect(once).toEqual([90, 0, 0]);
    expect(rotatedBounds(box, once).size.map((n) => Math.round(n))).toEqual([30, 10, 20]);
    expect(rotatedBounds(box, twice).size.map((n) => Math.round(n))).toEqual([10, 30, 20]);
    expect(rotate90(rotate90(rotate90(once, 'x'), 'x'), 'x').map((n) => Math.abs(n) % 360)).toEqual([
      0, 0, 0,
    ]);
  });
});
