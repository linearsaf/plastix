import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { describe, expect, it } from 'vitest';
import { loadModel, MAX_MODEL_BYTES, ModelLoadError } from './load-model.ts';

type Vec3 = [number, number, number];

/** A closed cube from `min` to `max` as 12 outward-facing triangles. */
function cubeTriangles([x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): [Vec3, Vec3, Vec3][] {
  const quads: [Vec3, Vec3, Vec3, Vec3][] = [
    [
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y0, z0],
    ], // bottom (-z)
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ], // top (+z)
    [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ], // front (-y)
    [
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
    ], // back (+y)
    [
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
    ], // left (-x)
    [
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [x1, y0, z1],
    ], // right (+x)
  ];
  return quads.flatMap(([a, b, c, d]) => [
    [a, b, c],
    [a, c, d],
  ]);
}

const CUBE_10_STL = [
  'solid cube',
  ...cubeTriangles([0, 0, 0], [10, 10, 10]).flatMap((tri) => [
    '  facet normal 0 0 0',
    '    outer loop',
    ...tri.map((v) => `      vertex ${v.join(' ')}`),
    '    endloop',
    '  endfacet',
  ]),
  'endsolid cube',
].join('\n');

function file(contents: BlobPart, name: string) {
  return new File([contents], name);
}

async function loadError(promise: Promise<unknown>): Promise<ModelLoadError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ModelLoadError);
    return error as ModelLoadError;
  }
  throw new Error('expected loadModel to reject');
}

/** A minimal 3MF archive: one object per cube, each placed by a build item. */
function threeMf(cubes: [Vec3, Vec3][]) {
  const objects = cubes.map(([min, max], i) => {
    const tris = cubeTriangles(min, max);
    const vertices = tris.flat().map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`);
    const triangles = tris.map((_, t) => `<triangle v1="${t * 3}" v2="${t * 3 + 1}" v3="${t * 3 + 2}"/>`);
    return `<object id="${i + 1}" type="model"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`;
  });
  const items = cubes.map((_, i) => `<item objectid="${i + 1}"/>`).join('');
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objects.join('')}</resources><build>${items}</build></model>`;
  const encode = (s: string) => new TextEncoder().encode(s);
  return zipSync({
    '[Content_Types].xml': encode(
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    ),
    '_rels/.rels': encode(
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    '3D/3dmodel.model': encode(model),
  });
}

describe('loadModel', () => {
  it('measures an ASCII STL cube of 10 mm', async () => {
    const model = await loadModel(file(CUBE_10_STL, 'kubus.stl'));

    expect(model.name).toBe('kubus.stl');
    expect(model.sizeMm).toEqual([10, 10, 10]);
    expect(model.volumeMm3).toBeCloseTo(1000, 6);
    expect(model.geometry.getAttribute('position').count).toBe(36);
  });

  it('centres the geometry on the plate origin and rests it on z = 0', async () => {
    const shifted = CUBE_10_STL.replaceAll(/vertex (\S+) (\S+) (\S+)/g, (_, x, y, z) => {
      return `vertex ${Number(x) + 40} ${Number(y) - 7} ${Number(z) + 12}`;
    });
    const { geometry } = await loadModel(file(shifted, 'geser.STL'));

    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    expect(box?.min.toArray()).toEqual([-5, -5, 0]);
    expect(box?.max.toArray()).toEqual([5, 5, 10]);
  });

  it('reads the binary sample model shipped with the homepage', async () => {
    const bytes = readFileSync(join(import.meta.dirname, '../../public/samples/stand-hp-meja.stl'));
    const model = await loadModel(file(bytes, 'stand-hp-meja.stl'));

    expect(model.sizeMm[0]).toBeCloseTo(70, 3);
    expect(model.sizeMm[1]).toBeCloseTo(80, 3);
    expect(model.sizeMm[2]).toBeCloseTo(77.18, 2);
    expect(model.volumeMm3).toBeGreaterThan(50_000);
  });

  it('merges every object of a 3MF into one geometry', async () => {
    const archive = threeMf([
      [
        [0, 0, 0],
        [60, 45, 30],
      ],
      [
        [75, 0, 0],
        [139.6, 49.6, 10],
      ],
    ]);
    const model = await loadModel(file(archive, 'kotak.3mf'));

    expect(model.sizeMm[0]).toBeCloseTo(139.6, 4);
    expect(model.sizeMm[1]).toBeCloseTo(49.6, 4);
    expect(model.sizeMm[2]).toBeCloseTo(30, 4);
    expect(model.volumeMm3).toBeCloseTo(60 * 45 * 30 + 64.6 * 49.6 * 10, 0);
  });

  it('merges the groups of an OBJ into one geometry', async () => {
    const obj = [
      'o alas',
      'v 0 0 0',
      'v 20 0 0',
      'v 20 30 0',
      'v 0 30 0',
      'f 1 2 3',
      'f 1 3 4',
      'o puncak',
      'v 0 0 12',
      'v 20 0 12',
      'v 10 30 12',
      'f 5 6 7',
    ].join('\n');
    const model = await loadModel(file(obj, 'pelat.obj'));

    expect(model.sizeMm).toEqual([20, 30, 12]);
  });

  it('rejects a STEP file as an unsupported format', async () => {
    const error = await loadError(loadModel(file('ISO-10303-21;', 'cube.step')));

    expect(error.code).toBe('unsupported-format');
  });

  it('rejects a file over 100 MB before reading it', async () => {
    const big = file('solid x', 'besar.stl');
    Object.defineProperty(big, 'size', { value: 150 * 1024 * 1024 });

    const error = await loadError(loadModel(big));

    expect(MAX_MODEL_BYTES).toBe(104857600);
    expect(error.code).toBe('too-large');
  });

  it('rejects an STL that holds random text', async () => {
    const error = await loadError(loadModel(file('ini bukan model 3D, cuma catatan belanja', 'rusak.stl')));

    expect(['parse-failed', 'empty-geometry']).toContain(error.code);
  });

  it('rejects an ASCII STL without any facet as empty', async () => {
    // Exporters name the solid after the part, so even an empty file runs past the 84-byte binary header.
    const solid = 'kosong_diekspor_dari_aplikasi_cad_tanpa_satu_pun_permukaan_yang_tersisa_v3';
    const error = await loadError(loadModel(file(`solid ${solid}\nendsolid ${solid}\n`, 'kosong.stl')));

    expect(error.code).toBe('empty-geometry');
  });

  it('reports read progress and finishes at 1', async () => {
    const seen: number[] = [];
    await loadModel(file(CUBE_10_STL, 'kubus.stl'), { onProgress: (p) => seen.push(p) });

    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((p, i) => p >= 0 && p <= 1 && (i === 0 || p >= (seen[i - 1] ?? 0)))).toBe(true);
    expect(seen.at(-1)).toBe(1);
  });
});
