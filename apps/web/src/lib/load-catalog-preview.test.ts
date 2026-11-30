import { BoxGeometry, Mesh, MeshStandardMaterial, Scene } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { describe, expect, it } from 'vitest';
import { MAX_SLOTS } from './demo-filaments.ts';
import { loadCatalogPreview, parseCatalogPreview } from './load-catalog-preview.ts';

/** A glTF scene (Y up) of boxes, one material each; box i sits to the right of the previous one. */
async function glb(boxes: [number, number, number][]): Promise<ArrayBuffer> {
  const scene = new Scene();
  let x = 0;
  boxes.forEach(([w, h, d], i) => {
    const material = new MeshStandardMaterial({ color: i % 2 === 0 ? 0xff0000 : 0x00ff00 });
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.position.set(x + w / 2, 7 + h / 2, 3);
    x += w + 5;
    scene.add(mesh);
  });
  return (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer;
}

describe('parseCatalogPreview', () => {
  it('measures the model in the slicer convention (glTF Y becomes Z)', async () => {
    const model = await parseCatalogPreview(
      await glb([
        [40, 20, 10],
        [10, 10, 10],
      ]),
      'x',
    );
    // X: 40 + 5 gap + 10 = 55; slicer Y = glTF depth 10; slicer Z = glTF height 20.
    expect(model.sizeMm[0]).toBeCloseTo(55, 2);
    expect(model.sizeMm[1]).toBeCloseTo(10, 2);
    expect(model.sizeMm[2]).toBeCloseTo(20, 2);
    expect(model.name).toBe('x');
  });

  it('rests on Z = 0 and is centred on X/Y', async () => {
    const model = await parseCatalogPreview(
      await glb([
        [40, 20, 10],
        [10, 10, 10],
      ]),
      'x',
    );
    const box = model.geometry.boundingBox;
    expect(box?.min.z).toBeCloseTo(0, 6);
    expect(((box?.min.x ?? 0) + (box?.max.x ?? 0)) / 2).toBeCloseTo(0, 4);
    expect(((box?.min.y ?? 0) + (box?.max.y ?? 0)) / 2).toBeCloseTo(0, 4);
  });

  it('gives one slot per material, with volume and colours', async () => {
    const model = await parseCatalogPreview(
      await glb([
        [40, 20, 10],
        [10, 10, 10],
      ]),
      'x',
    );
    expect(model.slotCount).toBe(2);
    expect(model.parts.map((p) => p.slot)).toEqual([0, 1]);
    expect(model.volumeMm3).toBeCloseTo(40 * 20 * 10 + 1000, 0);
    expect(model.slotColors).toHaveLength(2);
    expect(model.slotColors[0]).toBe('#ff0000');
    expect(model.paintSimplified).toBe(false);
  });

  it('folds materials beyond MAX_SLOTS into the last slot', async () => {
    const boxes: [number, number, number][] = Array.from({ length: MAX_SLOTS + 2 }, () => [10, 10, 10]);
    const model = await parseCatalogPreview(await glb(boxes), 'x');
    expect(model.slotCount).toBe(MAX_SLOTS);
    expect(model.parts.map((p) => p.slot)).toEqual(Array.from({ length: MAX_SLOTS }, (_, i) => i));
    expect(model.slotColors).toHaveLength(MAX_SLOTS);
    expect(model.volumeMm3).toBeCloseTo((MAX_SLOTS + 2) * 1000, 0);
  });
});

describe('loadCatalogPreview', () => {
  it('rejects with AbortError when the signal is aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(loadCatalogPreview('/x.glb', { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
