import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import type { LoadedModel } from '@/lib/load-model.ts';
import { sha256 } from '@/lib/model/hash.ts';
import { type Rotation, rotate90, rotationMatrix } from '@/lib/model/orient.ts';
import { type ParsedModel, parseModel } from '@/lib/model/parse-client.ts';
import { concat } from '@/lib/model/parse-core.ts';
import { splitObjects } from '@/lib/model/split.ts';
import type { ItemSource } from './items.ts';

/*
 * The workspace's model work, fetched with the first file (three.js and the parser stay out of the
 * page bundle): reading a file, splitting a multi-object 3MF, and the plate preview of an item in
 * its current orientation and scale, placed the way the sandbox places it (rotated about the file
 * origin, scaled, centred on the plate, resting on the bed).
 */

export { type ParsedModel, parseModel, rotate90 };

export type IntakeMode = 'single' | 'split' | 'together';

/**
 * The items a read file becomes: itself (STL, OBJ, a 3MF printed together, as one model file), or
 * one binary STL per object of a 3MF ("pisah"), each with its own hash for its own upload.
 */
export async function sourcesFrom(
  file: File,
  parsed: ParsedModel,
  mode: IntakeMode,
): Promise<{ name: string; source: ItemSource }[]> {
  if (mode !== 'split') {
    return [
      {
        name: file.name,
        source: {
          file,
          sha256: parsed.sha256,
          geometries: parsed.objects.map((o) => o.geometry),
          sizeMm: parsed.sizeMm,
          autoRotation: parsed.autoRotation,
          painted: parsed.painted,
        },
      },
    ];
  }
  const files = splitObjects(parsed);
  return Promise.all(
    files.map(async (part, i) => {
      const object = parsed.objects[i] as ParsedModel['objects'][number];
      return {
        name: part.name,
        source: {
          file: part,
          sha256: await sha256(part),
          geometries: [object.geometry],
          sizeMm: object.sizeMm,
          autoRotation: object.autoRotation,
          painted: false,
        },
      };
    }),
  );
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** The item as it will print: `scale` is the total factor (unit correction × customer scale). */
export function previewModel(
  name: string,
  geometries: readonly BufferGeometry[],
  rotation: Rotation,
  scale: number,
): LoadedModel {
  const soups = geometries.map((g) => g.getAttribute('position').array as Float32Array);
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(soups.length === 1 ? (soups[0] as Float32Array).slice() : concat(soups), 3),
  );
  geometry.applyMatrix4(new Matrix4().makeScale(scale, scale, scale).premultiply(rotationMatrix(rotation)));
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const size = box ? box.getSize(new Vector3()) : new Vector3();
  const center = box ? box.getCenter(new Vector3()) : new Vector3();
  geometry.translate(-center.x, -center.y, -(box?.min.z ?? 0));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return {
    name,
    geometry,
    sizeMm: [round(size.x), round(size.y), round(size.z)],
    volumeMm3: 0,
    parts: [{ geometry, slot: 0 }],
    slotCount: 1,
    slotColors: [undefined],
    paintSimplified: false,
  };
}
