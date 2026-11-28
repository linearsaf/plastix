import { createHash } from 'node:crypto';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseModel } from './parse-client.ts';
import { ModelLoadError, type ParseMessage, type ParseRequest } from './parse-core.ts';
import { handleParseRequest } from './parse-handler.ts';
import { boxTriangles, threeMfOf } from './shapes.fixture.ts';

const STL_CUBE = [
  'solid cube',
  ...boxTriangles([0, 0, 0], [10, 10, 10]).flatMap((tri) => [
    'facet normal 0 0 0',
    'outer loop',
    ...tri.map((v) => `vertex ${v.join(' ')}`),
    'endloop',
    'endfacet',
  ]),
  'endsolid cube',
].join('\n');

/** A stand-in for the browser Worker that runs the real worker handler and records transfers. */
class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: { data: ParseMessage }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly url: string;
  readonly options: unknown;
  requests: ParseRequest[] = [];
  transfers: Transferable[][] = [];
  terminated = false;

  constructor(url: URL | string, options?: unknown) {
    this.url = String(url);
    this.options = options;
    FakeWorker.instances.push(this);
  }

  postMessage(request: ParseRequest) {
    this.requests.push(request);
    void handleParseRequest(request, (message, transfer) => {
      this.transfers.push(transfer);
      queueMicrotask(() => this.onmessage?.({ data: message }));
    });
  }

  terminate() {
    this.terminated = true;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.instances = [];
});

describe('parseModel', () => {
  it('parses in a module Web Worker, handing the file over and transferring the triangles back', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const file = new File([STL_CUBE], 'kubus.stl');
    const parsed = await parseModel(file);
    const worker = FakeWorker.instances[0] as FakeWorker;

    expect(FakeWorker.instances).toHaveLength(1);
    expect(worker.url).toContain('parse.worker');
    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.requests[0]?.file).toBe(file);
    expect(worker.terminated).toBe(true);
    const positions = parsed.objects[0]?.geometry.getAttribute('position').array as Float32Array;
    expect(worker.transfers.at(-1)).toContain(positions.buffer);
    expect(parsed.objects[0]?.sizeMm).toEqual([10, 10, 10]);
  });

  it('turns an error the worker reports into a ModelLoadError with its code', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const error = await parseModel(new File(['bukan model'], 'rusak.stl')).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ModelLoadError);
    expect(['parse-failed', 'empty-geometry']).toContain((error as ModelLoadError).code);
    expect(FakeWorker.instances[0]?.terminated).toBe(true);
  });

  it('parses on the main thread when Worker does not exist, with the same result', async () => {
    expect(typeof Worker).toBe('undefined');
    const bytes = new TextEncoder().encode(STL_CUBE);
    const parsed = await parseModel(new File([bytes], 'kubus.stl'));

    expect(parsed.format).toBe('stl');
    expect(parsed.sizeBytes).toBe(bytes.length);
    expect(parsed.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(parsed.objects).toHaveLength(1);
    expect(parsed.objects[0]?.bbox).toEqual({ min: [0, 0, 0], max: [10, 10, 10] });
    expect(parsed.sizeMm).toEqual([10, 10, 10]);
    expect(parsed.autoRotation).toEqual([0, 0, 0]);
    expect(parsed.painted).toBe(false);
  });

  it('keeps each object of a multi-object 3MF apart, where the file places it', async () => {
    const archive = threeMfOf(
      [boxTriangles([0, 0, 0], [10, 10, 10]), boxTriangles([0, 0, 0], [20, 30, 5])],
      [undefined, '1 0 0 0 1 0 0 0 1 50 0 0'],
    );
    const parsed = await parseModel(new File([archive], 'dua.3mf'));

    expect(parsed.objects.map((o) => o.sizeMm)).toEqual([
      [10, 10, 10],
      [20, 30, 5],
    ]);
    expect(parsed.objects[1]?.bbox.min).toEqual([50, 0, 0]);
    expect(parsed.sizeMm).toEqual([70, 30, 10]);
  });

  it('flags a 3MF with painted triangles and preserves per-extruder volumes', async () => {
    const tris = boxTriangles([0, 0, 0], [10, 10, 10]);
    const vertices = tris.flat().map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`);
    const triangles = tris.map(
      (_, t) =>
        `<triangle v1="${t * 3}" v2="${t * 3 + 1}" v3="${t * 3 + 2}"${t === 0 ? ' paint_color="8"' : ''}/>`,
    );
    const encode = (s: string) => new TextEncoder().encode(s);
    const archive = zipSync({
      '3D/3dmodel.model': encode(
        `<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`,
      ),
      'Metadata/project_settings.config': encode(JSON.stringify({ filament_colour: ['#418FDE', '#FFFF80'] })),
    });
    const parsed = await parseModel(new File([archive], 'dicat.3mf'));

    expect(parsed.painted).toBe(true);
    expect(parsed.objects).toHaveLength(1);
    expect(parsed.objects[0]?.volumes?.map((v) => v.extruder).sort()).toEqual([1, 2]);
    expect(parsed.filamentColors).toEqual(['#418fde', '#ffff80']);
  });

  it('rejects an unsupported format and an oversized file without starting a worker', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const big = new File(['solid x'], 'besar.stl');
    Object.defineProperty(big, 'size', { value: 150 * 1024 * 1024 });

    await expect(parseModel(new File(['x'], 'part.step'))).rejects.toMatchObject({
      code: 'unsupported-format',
    });
    await expect(parseModel(big)).rejects.toMatchObject({ code: 'too-large' });
    expect(FakeWorker.instances).toHaveLength(0);
  });
});
