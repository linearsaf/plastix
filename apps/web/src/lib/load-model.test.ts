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

interface BambuPart {
  cube: [Vec3, Vec3];
  extruder?: number;
  subtype?: 'normal_part' | 'negative_part' | 'modifier_part';
  painted?: boolean;
}

/**
 * A 3MF laid out the way Bambu Studio saves one: meshes in 3D/Objects/, root objects made of
 * components (production extension), extruders per object and per part in model_settings.config,
 * filament colours in project_settings.config.
 */
function bambu3mf(objects: { extruder?: number; parts: BambuPart[] }[], filamentColour: string[]) {
  let next = 1;
  const meshes: string[] = [];
  const roots: string[] = [];
  const settings: string[] = [];
  objects.forEach((object, o) => {
    const rootId = 100 + o;
    const components: string[] = [];
    const parts: string[] = [];
    for (const part of object.parts) {
      const meshId = next++;
      const tris = cubeTriangles(...part.cube);
      const vertices = tris.flat().map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`);
      const paint = part.painted ? ' paint_color="8"' : '';
      const triangles = tris.map(
        (_, t) => `<triangle v1="${t * 3}" v2="${t * 3 + 1}" v3="${t * 3 + 2}"${t === 0 ? paint : ''}/>`,
      );
      const type = (part.subtype ?? 'normal_part') === 'normal_part' ? 'model' : 'other';
      meshes.push(
        `<object id="${meshId}" type="${type}"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`,
      );
      components.push(
        `<component p:path="/3D/Objects/object_1.model" objectid="${meshId}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>`,
      );
      const partExtruder = part.extruder ? `<metadata key="extruder" value="${part.extruder}"/>` : '';
      parts.push(`<part id="${meshId}" subtype="${part.subtype ?? 'normal_part'}">${partExtruder}</part>`);
    }
    roots.push(
      `<object id="${rootId}" type="model"><components>${components.join('')}</components></object>`,
    );
    const objectExtruder = object.extruder ? `<metadata key="extruder" value="${object.extruder}"/>` : '';
    settings.push(`<object id="${rootId}">${objectExtruder}${parts.join('')}</object>`);
  });
  const ns =
    'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"';
  const items = objects
    .map((_, o) => `<item objectid="${100 + o}" transform="1 0 0 0 1 0 0 0 1 128 128 0" printable="1"/>`)
    .join('');
  const encode = (s: string) => new TextEncoder().encode(s);
  return zipSync({
    '[Content_Types].xml': encode(
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    ),
    '_rels/.rels': encode(
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    '3D/3dmodel.model': encode(
      `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" ${ns} requiredextensions="p"><metadata name="Application">BambuStudio-01.09.03.50</metadata><resources>${roots.join('')}</resources><build>${items}</build></model>`,
    ),
    '3D/_rels/3dmodel.model.rels': encode(
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/Objects/object_1.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    '3D/Objects/object_1.model': encode(
      `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" ${ns}><resources>${meshes.join('')}</resources><build/></model>`,
    ),
    'Metadata/model_settings.config': encode(
      `<?xml version="1.0" encoding="UTF-8"?><config>${settings.join('')}<plate><metadata key="plater_id" value="1"/></plate></config>`,
    ),
    'Metadata/project_settings.config': encode(
      JSON.stringify({ filament_colour: filamentColour, filament_type: filamentColour.map(() => 'PLA') }),
    ),
  });
}

const triangleCount = (geometry: { getAttribute(name: 'position'): { count: number } }) =>
  geometry.getAttribute('position').count / 3;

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
    // No slicer metadata: nothing assigns colours, so the model prints from one slot.
    expect(model.slotCount).toBe(1);
    expect(model.parts.map((p) => p.slot)).toEqual([0]);
    expect(model.slotColors).toEqual([undefined]);
    expect(model.painted).toBe(false);
  });

  it('gives an STL one part in one slot, sharing the model geometry', async () => {
    const model = await loadModel(file(CUBE_10_STL, 'kubus.stl'));

    expect(model.slotCount).toBe(1);
    expect(model.parts).toHaveLength(1);
    expect(model.parts[0]?.slot).toBe(0);
    expect(model.parts[0]?.geometry).toBe(model.geometry);
  });

  it('gives each extruder of a Bambu Studio 3MF with two parts its own slot', async () => {
    const archive = bambu3mf(
      [
        {
          extruder: 1,
          parts: [
            {
              cube: [
                [0, 0, 0],
                [60, 45, 30],
              ],
            },
          ],
        },
        {
          extruder: 2,
          parts: [
            {
              cube: [
                [75, 0, 0],
                [139.6, 49.6, 10],
              ],
            },
          ],
        },
      ],
      ['#3A894B', '#F2F1EC'],
    );
    const model = await loadModel(file(archive, 'kotak-tutup-2-bagian.3mf'));

    expect(model.slotCount).toBe(2);
    expect(model.parts.map((p) => p.slot)).toEqual([0, 1]);
    expect(model.parts.map((p) => triangleCount(p.geometry))).toEqual([12, 12]);
    expect(model.slotColors).toEqual(['#3a894b', '#f2f1ec']);
    expect(model.sizeMm[0]).toBeCloseTo(139.6, 4);
    expect(model.sizeMm[2]).toBeCloseTo(30, 4);
    expect(triangleCount(model.geometry)).toBe(24);
  });

  it('reads part extruders inside one object, numbers slots by extruder and skips negative volumes', async () => {
    const archive = bambu3mf(
      [
        {
          extruder: 3,
          parts: [
            {
              cube: [
                [0, 0, 0],
                [40, 40, 20],
              ],
            },
            {
              cube: [
                [0, 0, 20],
                [40, 40, 25],
              ],
              extruder: 1,
            },
            // A magnet pocket: subtracted by the slicer, never drawn.
            {
              cube: [
                [-30, -30, -30],
                [90, 90, 90],
              ],
              subtype: 'negative_part',
            },
          ],
        },
      ],
      ['#FFFF80', '#000000', '#008000'],
    );
    const model = await loadModel(file(archive, 'naga.3mf'));

    expect(model.sizeMm).toEqual([40, 40, 25]);
    expect(model.slotCount).toBe(2);
    // Extruder 1 is slot 1 and extruder 3 slot 2, so chips read in the slicer's order.
    expect(model.parts.map((p) => p.slot).sort()).toEqual([0, 1]);
    expect(model.slotColors).toEqual(['#ffff80', '#008000']);
  });

  it('rejects a 3MF that needs more colours than the four AMS slots', async () => {
    const archive = bambu3mf(
      [1, 2, 3, 4, 5].map((extruder, i) => ({
        extruder,
        parts: [
          {
            cube: [
              [i * 20, 0, 0],
              [i * 20 + 10, 10, 10],
            ] as [Vec3, Vec3],
          },
        ],
      })),
      ['#000000', '#111111', '#222222', '#333333', '#444444'],
    );
    const error = await loadError(loadModel(file(archive, 'pelangi.3mf')));

    expect(error.code).toBe('too-many-colors');
  });

  it('notes per-triangle colour painting and shows the model in its base colour', async () => {
    const archive = bambu3mf(
      [
        {
          extruder: 3,
          parts: [
            {
              cube: [
                [0, 0, 0],
                [30, 30, 30],
              ],
              painted: true,
            },
          ],
        },
      ],
      ['#212721', '#FF8D14', '#008000'],
    );
    const model = await loadModel(file(archive, 'kadal.3mf'));

    expect(model.painted).toBe(true);
    expect(model.slotCount).toBe(1);
    expect(model.slotColors).toEqual(['#008000']);
  });

  it('reads the multi-colour sample shipped with the homepage as two slots', async () => {
    const bytes = readFileSync(join(import.meta.dirname, '../../public/samples/kotak-tutup-2-bagian.3mf'));
    const model = await loadModel(file(bytes, 'kotak-tutup-2-bagian.3mf'));

    expect(model.sizeMm[0]).toBeCloseTo(139.6, 3);
    expect(model.sizeMm[1]).toBeCloseTo(49.6, 3);
    expect(model.sizeMm[2]).toBeCloseTo(30, 3);
    expect(model.slotCount).toBe(2);
    expect(new Set(model.slotColors).size).toBe(2);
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
