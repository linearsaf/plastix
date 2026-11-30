import {
  BufferGeometry,
  Float32BufferAttribute,
  type Material,
  type Mesh,
  type Object3D,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAX_SLOTS } from './demo-filaments.ts';
import {
  enclosedVolume,
  type LoadedModel,
  type LoadedPart,
  ModelLoadError,
  plateOffset,
  round,
} from './load-model.ts';

/*
 * Reads a catalog preview mesh (the GLB the slicer sandbox writes next to a sliced file) into the
 * same LoadedModel the plate scene draws for a dropped file: millimetres, Z up, centred on X/Y and
 * resting on Z = 0. The sandbox exports the preview already in slicer space (mm, Z up), so axes are kept as is. One part
 * per material, in the order the materials first appear; materials past MAX_SLOTS share the last slot.
 */

export interface LoadCatalogPreviewOptions {
  /** Download progress in [0, 1]; only reported when the response carries a Content-Length. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export async function loadCatalogPreview(
  url: string,
  options: LoadCatalogPreviewOptions = {},
): Promise<LoadedModel> {
  const { onProgress, signal } = options;
  signal?.throwIfAborted();
  const response = await fetch(url, signal ? { signal } : {});
  if (!response.ok) throw new ModelLoadError('parse-failed');
  const buffer = await readBody(response, onProgress);
  signal?.throwIfAborted();
  const model = await parseCatalogPreview(buffer, nameOf(url));
  signal?.throwIfAborted();
  onProgress?.(1);
  return model;
}

function nameOf(url: string): string {
  const path = url.split('#')[0]?.split('?')[0] ?? url;
  const key = new URL(url, 'http://localhost').searchParams.get('key') ?? path;
  return key.split('/').pop() || 'preview.glb';
}

async function readBody(
  response: Response,
  onProgress: ((fraction: number) => void) | undefined,
): Promise<ArrayBuffer> {
  const total = Number(response.headers.get('content-length'));
  if (!response.body || !onProgress || !Number.isFinite(total) || total <= 0) {
    return response.arrayBuffer();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(Math.min(received / total, 1));
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

export async function parseCatalogPreview(buffer: ArrayBuffer, name: string): Promise<LoadedModel> {
  let scene: Object3D;
  try {
    scene = (await new GLTFLoader().parseAsync(buffer, '')).scene;
  } catch {
    throw new ModelLoadError('parse-failed');
  }
  scene.updateMatrixWorld(true);

  // Geometry per material (first-seen order), baked into world space; no axis change.
  const groups = new Map<Material, BufferGeometry[]>();
  scene.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const source = mesh.geometry;
    const position = source.getAttribute('position');
    if (!position) return;
    const index = source.getIndex();
    const ranges = source.groups.length
      ? source.groups
      : [{ start: 0, count: index ? index.count : position.count, materialIndex: 0 }];
    for (const range of ranges) {
      const material = materials[range.materialIndex ?? 0] ?? materials[0];
      if (!material) continue;
      const soup = new Float32Array(range.count * 3);
      const v = new Vector3();
      for (let i = 0; i < range.count; i++) {
        v.fromBufferAttribute(position, index ? index.getX(range.start + i) : range.start + i);
        v.applyMatrix4(mesh.matrixWorld);
        soup.set([v.x, v.y, v.z], i * 3);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(soup, 3));
      const list = groups.get(material);
      if (list) list.push(geometry);
      else groups.set(material, [geometry]);
    }
  });

  const entries = [...groups.entries()];
  if (entries.length === 0) throw new ModelLoadError('empty-geometry');
  const slotGeometries: BufferGeometry[][] = [];
  const slotColors: (string | undefined)[] = [];
  entries.forEach(([material, list], i) => {
    const slot = Math.min(i, MAX_SLOTS - 1);
    slotGeometries[slot] = [...(slotGeometries[slot] ?? []), ...list];
    if (slotColors[slot] === undefined) slotColors[slot] = colorOf(material);
  });

  const merged = slotGeometries.map((list) => mergeGeometries(list, false) as BufferGeometry);
  const all =
    merged.length === 1
      ? (merged[0] as BufferGeometry)
      : mergeGeometries(
          merged.map((g) => g.clone()),
          false,
        );
  all.computeBoundingBox();
  const box = all.boundingBox;
  const size = box?.getSize(new Vector3());
  if (
    !box ||
    !size ||
    ![size.x, size.y, size.z].every(Number.isFinite) ||
    Math.max(size.x, size.y, size.z) <= 0
  ) {
    throw new ModelLoadError('empty-geometry');
  }

  const [dx, dy, dz] = plateOffset(box);
  const parts: LoadedPart[] = merged.map((geometry, slot) => ({
    geometry: geometry.translate(dx, dy, dz),
    slot,
  }));
  // One slot draws the whole geometry itself; several slots each keep their own part.
  const geometry = merged.length === 1 ? (merged[0] as BufferGeometry) : all.translate(dx, dy, dz);
  for (const g of merged.length === 1
    ? parts.map((p) => p.geometry)
    : [geometry, ...parts.map((p) => p.geometry)]) {
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }

  return {
    name,
    geometry,
    sizeMm: [round(size.x), round(size.y), round(size.z)],
    volumeMm3: enclosedVolume(geometry),
    parts,
    slotCount: merged.length,
    slotColors,
    paintSimplified: false,
  };
}

function colorOf(material: Material): string | undefined {
  const color = (material as { color?: { getHexString(): string } }).color;
  return color ? `#${color.getHexString()}` : undefined;
}
