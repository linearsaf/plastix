import { describe, expect, it } from 'vitest';
import { parseModel } from './parse-client.ts';
import { boxTriangles, threeMfOf } from './shapes.fixture.ts';
import { splitObjects } from './split.ts';

describe('splitObjects', () => {
  it('turns a 3MF with 2 objects into 2 binary STL files that each parse again', async () => {
    const archive = threeMfOf(
      [boxTriangles([0, 0, 0], [10, 10, 10]), boxTriangles([0, 0, 0], [20, 30, 5])],
      [undefined, '1 0 0 0 1 0 0 0 1 50 0 0'],
    );
    const parsed = await parseModel(new File([archive], 'dua-bagian.3mf'));
    const files = splitObjects(parsed);

    expect(files.map((f) => f.name)).toEqual(['dua-bagian-1.stl', 'dua-bagian-2.stl']);
    // Binary STL: 80-byte header, uint32 count, 50 bytes per triangle.
    expect(files.map((f) => f.size)).toEqual([84 + 50 * 12, 84 + 50 * 12]);

    const again = await Promise.all(files.map((f) => parseModel(f)));
    expect(again.map((p) => p.objects.length)).toEqual([1, 1]);
    expect(again.map((p) => p.sizeMm)).toEqual([
      [10, 10, 10],
      [20, 30, 5],
    ]);
    // Each object keeps its own geometry where the file had it, in millimetres.
    expect(again[1]?.objects[0]?.bbox).toEqual({ min: [50, 0, 0], max: [70, 30, 5] });
  });

  it('writes outward facet normals', async () => {
    const parsed = await parseModel(
      new File([threeMfOf([boxTriangles([0, 0, 0], [10, 10, 10])])], 'satu.3mf'),
    );
    const [stl] = splitObjects(parsed);
    const view = new DataView(await (stl as File).arrayBuffer());

    expect(view.getUint32(80, true)).toBe(12);
    // First triangle is the bottom: normal (0, 0, -1).
    expect([view.getFloat32(84, true), view.getFloat32(88, true), view.getFloat32(92, true)]).toEqual([
      0, 0, -1,
    ]);
  });
});
