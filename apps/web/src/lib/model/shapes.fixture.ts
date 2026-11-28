import { zipSync } from 'three/addons/libs/fflate.module.js';

/** Test shapes as triangle soups (xyz × 3 per triangle), outward-facing. Used by tests only. */

export type Vec3 = [number, number, number];

/** A closed box from `min` to `max` as 12 triangles. */
export function boxTriangles([x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): [Vec3, Vec3, Vec3][] {
  const quads: [Vec3, Vec3, Vec3, Vec3][] = [
    [
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y0, z0],
    ],
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ],
    [
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
    ],
    [
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
    ],
    [
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [x1, y0, z1],
    ],
  ];
  return quads.flatMap(([a, b, c, d]) => [
    [a, b, c],
    [a, c, d],
  ]);
}

/** A square pyramid: base `side` × `side` on z = 0 centred on the origin, apex at `height`. */
export function pyramidTriangles(side: number, height: number): [Vec3, Vec3, Vec3][] {
  const h = side / 2;
  const a: Vec3 = [-h, -h, 0];
  const b: Vec3 = [h, -h, 0];
  const c: Vec3 = [h, h, 0];
  const d: Vec3 = [-h, h, 0];
  const apex: Vec3 = [0, 0, height];
  return [
    [a, c, b],
    [a, d, c],
    [a, b, apex],
    [b, c, apex],
    [c, d, apex],
    [d, a, apex],
  ];
}

export const soup = (triangles: [Vec3, Vec3, Vec3][]) => new Float32Array(triangles.flat(2));

/** A 3MF archive with one object (and one build item) per triangle list. */
export function threeMfOf(objects: [Vec3, Vec3, Vec3][][], transforms: (string | undefined)[] = []) {
  const resources = objects.map((tris, i) => {
    const vertices = tris.flat().map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`);
    const triangles = tris.map((_, t) => `<triangle v1="${t * 3}" v2="${t * 3 + 1}" v3="${t * 3 + 2}"/>`);
    return `<object id="${i + 1}" type="model"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`;
  });
  const items = objects
    .map((_, i) => {
      const transform = transforms[i] ? ` transform="${transforms[i]}"` : '';
      return `<item objectid="${i + 1}"${transform}/>`;
    })
    .join('');
  const encode = (s: string) => new TextEncoder().encode(s);
  return zipSync({
    '_rels/.rels': encode(
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    '3D/3dmodel.model': encode(
      `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${resources.join('')}</resources><build>${items}</build></model>`,
    ),
  });
}
