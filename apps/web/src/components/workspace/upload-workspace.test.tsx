import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuoteCheck, QuoteResult } from '@/lib/workspace/api.ts';
import { handOffFiles } from '@/lib/workspace/file-store.ts';
import id from '../../../messages/id.json';
import { UploadWorkspace } from './upload-workspace.tsx';

/* A fake API (the routes' contract) and a fake pipeline (no Worker, no three.js work). */
const api = vi.hoisted(() => {
  class WorkspaceError extends Error {
    readonly code: string;
    readonly status: number;
    constructor(code: string, status = 0) {
      super(code);
      this.code = code;
      this.status = status;
    }
  }
  type Handlers = {
    onProgress: (p: { phase: string; pct: number }) => void;
    onDone: (r: unknown) => void;
    onFailed: (reason: string) => void;
    onLost: () => void;
  };
  return {
    WorkspaceError,
    fetchCatalog: vi.fn(),
    uploadModel: vi.fn(),
    requestQuote: vi.fn(),
    readQuote: vi.fn(),
    streams: [] as { jobId: string; pricing: unknown; handlers: Handlers; closed: boolean }[],
    streamQuote: vi.fn(),
  };
});
vi.mock('@/lib/workspace/api.ts', () => ({
  WorkspaceError: api.WorkspaceError,
  fetchCatalog: api.fetchCatalog,
  uploadModel: api.uploadModel,
  requestQuote: api.requestQuote,
  readQuote: api.readQuote,
  streamQuote: api.streamQuote,
}));

const pipeline = vi.hoisted(() => ({
  parseModel: vi.fn(),
  sourcesFrom: vi.fn(),
  previewModel: vi.fn(),
  rotate90: vi.fn((r: number[], axis: string) => (axis === 'x' ? [(r[0] ?? 0) + 90, r[1], r[2]] : r)),
}));
vi.mock('@/lib/workspace/pipeline.ts', () => pipeline);

const authMock = vi.hoisted(() => ({ ensureAnonymousSession: vi.fn(async () => undefined) }));
vi.mock('@/lib/auth/client.ts', () => authMock);

const CATALOG = {
  materials: [
    {
      code: 'PLA',
      name: 'PLA',
      supportsMultiColor: true,
      filaments: [
        {
          id: 'f-hijau',
          slug: 'pla-hijau',
          colorName: 'Hijau',
          colorHex: '#3a894b',
          finish: 'matte',
          translucent: false,
        },
        {
          id: 'f-merah',
          slug: 'pla-merah',
          colorName: 'Merah',
          colorHex: '#c62f2a',
          finish: 'matte',
          translucent: false,
        },
      ],
    },
    {
      code: 'PETG',
      name: 'PETG',
      supportsMultiColor: true,
      filaments: [
        {
          id: 'f-bening',
          slug: 'petg-bening',
          colorName: 'Bening',
          colorHex: '#e3ebe7',
          finish: 'matte',
          translucent: true,
        },
      ],
    },
  ],
  presets: [
    { code: 'detail', name: 'Detail', layerHeightMm: 0.12, infillPercent: 15, isDefault: false },
    { code: 'standar', name: 'Standar', layerHeightMm: 0.2, infillPercent: 15, isDefault: true },
    { code: 'cepat', name: 'Cepat', layerHeightMm: 0.24, infillPercent: 15, isDefault: false },
    { code: 'kuat', name: 'Kuat', layerHeightMm: 0.2, infillPercent: 35, isDefault: false },
  ],
};

const JOB_A = `slice-${'a'.repeat(40)}`;
const JOB_B = `slice-${'b'.repeat(40)}`;

const check = (
  code: string,
  status: QuoteCheck['status'],
  details: Record<string, unknown> = {},
  message = code,
): QuoteCheck => ({
  code,
  status,
  message,
  details,
});

function result(overrides: { [K in keyof QuoteResult]?: QuoteResult[K] | undefined } = {}): QuoteResult {
  return {
    status: 'PASS',
    checks: [
      check('file_valid', 'PASS'),
      check('mesh_health', 'PASS'),
      check('dimensions_vs_printer', 'PASS'),
    ],
    parts: [],
    weightG: 41,
    printTimeSeconds: 8280,
    priceIdr: 38_500,
    provisional: true,
    expiresAt: '2026-12-05T10:00:00.000Z',
    ...overrides,
  } as QuoteResult;
}

function source(name: string, sizeMm: [number, number, number] = [20, 20, 20]) {
  return {
    name,
    source: {
      file: new File(['solid'], name),
      sha256: 'a'.repeat(64),
      geometries: [{}],
      sizeMm,
      autoRotation: [90, 0, 0],
      painted: false,
    },
  };
}

function parsed(objects: number, format = 'stl', sizeMm: [number, number, number] = [20, 20, 20]) {
  return { format, sizeMm, objects: Array.from({ length: objects }, () => ({ sizeMm })) };
}

function previewOf(name: string, _g: unknown, _r: unknown, scale: number) {
  const geometry = { dispose: vi.fn(), uuid: `${name}-${scale}`, getAttribute: () => undefined };
  return {
    name,
    geometry,
    sizeMm: [20 * scale, 20 * scale, 20 * scale],
    volumeMm3: 0,
    parts: [{ geometry, slot: 0 }],
    slotCount: 1,
    slotColors: [undefined],
    paintSimplified: false,
  };
}

function renderWorkspace() {
  const view = render(
    <NextIntlClientProvider locale="id" messages={id} timeZone="Asia/Jakarta">
      <UploadWorkspace />
    </NextIntlClientProvider>,
  );
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { ...view, input };
}

const results = () => screen.getByTestId('result-panel');
/** Text inside the result block (the visible line; the live region may repeat it). */
const inResults = (text: string | RegExp) => {
  const found = within(results()).queryAllByText(text);
  if (found.length === 0) throw new Error(`not in the result block: ${text}`);
  return found[0] as HTMLElement;
};
const findInResults = (text: string | RegExp) => waitFor(() => inResults(text));
const lastStream = () => api.streams[api.streams.length - 1];

async function tickRights(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('checkbox', { name: /berhak mencetaknya/ }));
}

/** Ticks the box, drops an STL, and waits for its quote to be streaming. */
async function startQuote(user: ReturnType<typeof userEvent.setup>, name = 'kubus.stl') {
  renderWorkspace();
  await tickRights(user);
  fireEvent.drop(screen.getByRole('region', { name: 'Area unggah' }), {
    dataTransfer: { types: ['Files'], files: [new File(['solid'], name)] },
  });
  // Drop → parse → upload → quote → stream: past the default 1 s on a busy CI runner.
  await waitFor(() => expect(api.streamQuote).toHaveBeenCalled(), { timeout: 5_000 });
}

describe('UploadWorkspace', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    window.history.replaceState(null, '', '/unggah');
    api.streams.length = 0;
    api.fetchCatalog.mockReset().mockResolvedValue(CATALOG);
    api.uploadModel.mockReset().mockResolvedValue('0193a5f0-7c4e-7a8b-9c2d-1e3f4a5b6c7d');
    api.requestQuote.mockReset().mockResolvedValue(JOB_A);
    api.readQuote.mockReset().mockResolvedValue({ state: 'queued', progress: { phase: 'queued', pct: 0 } });
    api.streamQuote.mockReset().mockImplementation((jobId: string, pricing: unknown, handlers) => {
      const stream = { jobId, pricing, handlers, closed: false };
      api.streams.push(stream);
      return () => {
        stream.closed = true;
      };
    });
    pipeline.parseModel.mockReset().mockResolvedValue(parsed(1));
    pipeline.sourcesFrom.mockReset().mockImplementation(async (file: File) => [source(file.name)]);
    pipeline.previewModel.mockReset().mockImplementation(previewOf);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    handOffFiles([]);
  });

  it('accepts no file until the printing-rights statement is ticked, and says why', async () => {
    const user = userEvent.setup();
    renderWorkspace();
    const choose = screen.getByRole('button', { name: 'Pilih file' });
    expect(choose).toBeDisabled();
    expect(choose).toHaveAccessibleDescription(/Centang pernyataan ini dulu/);

    fireEvent.drop(screen.getByRole('region', { name: 'Area unggah' }), {
      dataTransfer: { types: ['Files'], files: [new File(['solid'], 'kubus.stl')] },
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(pipeline.parseModel).not.toHaveBeenCalled();

    await tickRights(user);
    expect(choose).toBeEnabled();
    fireEvent.drop(screen.getByRole('region', { name: 'Area unggah' }), {
      dataTransfer: { types: ['Files'], files: [new File(['solid'], 'kubus.stl')] },
    });
    await waitFor(() => expect(pipeline.parseModel).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.uploadModel).toHaveBeenCalledTimes(1));
  });

  it('keeps a file handed over from the homepage waiting until the box is ticked', async () => {
    const user = userEvent.setup();
    handOffFiles([new File(['solid'], 'dari-beranda.stl')]);
    renderWorkspace();

    expect(await screen.findByText(/dari-beranda\.stl siap diunggah/)).toBeTruthy();
    expect(pipeline.parseModel).not.toHaveBeenCalled();

    await tickRights(user);
    await waitFor(() => expect(api.uploadModel).toHaveBeenCalledTimes(1));
    expect((api.uploadModel.mock.calls[0]?.[0] as File | undefined)?.name).toBe('dari-beranda.stl');
  });

  it('asks how to print a multi-object 3MF, and "Pisah" makes one item per object', async () => {
    const user = userEvent.setup();
    pipeline.parseModel.mockResolvedValue(parsed(2, '3mf'));
    pipeline.sourcesFrom.mockImplementation(async (_file: File, _p: unknown, mode: string) =>
      mode === 'split' ? [source('kotak-1.stl'), source('kotak-2.stl')] : [source('kotak.3mf')],
    );
    api.requestQuote.mockResolvedValueOnce(JOB_A).mockResolvedValueOnce(JOB_B);
    renderWorkspace();
    await tickRights(user);
    fireEvent.drop(screen.getByRole('region', { name: 'Area unggah' }), {
      dataTransfer: { types: ['Files'], files: [new File(['pk'], 'kotak.3mf')] },
    });

    const dialog = await screen.findByRole('dialog', { name: 'kotak.3mf berisi 2 objek' });
    expect(within(dialog).getByRole('button', { name: /Cetak bersama \(satu pelat\)/ })).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: /Pisah jadi item terpisah/ }));

    expect(pipeline.sourcesFrom).toHaveBeenCalledWith(expect.any(File), expect.anything(), 'split');
    const list = await screen.findByRole('list', { name: 'Item' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2));
    await waitFor(() => expect(api.uploadModel).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(api.requestQuote).toHaveBeenCalledTimes(2));
    // Both jobs are in the URL, in item order.
    await waitFor(() => expect(window.location.search).toBe(`?q=${JOB_A},${JOB_B}&o=:1,:1`));
  });

  it('asks about the unit of a 2 mm model before quoting, and scales by the answer', async () => {
    const user = userEvent.setup();
    pipeline.sourcesFrom.mockResolvedValue([source('kecil.stl', [2, 2, 2])]);
    renderWorkspace();
    await tickRights(user);
    fireEvent.drop(screen.getByRole('region', { name: 'Area unggah' }), {
      dataTransfer: { types: ['Files'], files: [new File(['solid'], 'kecil.stl')] },
    });

    expect(await screen.findByText(/Sisi terpanjang model ini hanya 2 mm/)).toBeTruthy();
    await waitFor(() => expect(api.uploadModel).toHaveBeenCalled());
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
    expect(api.requestQuote).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Dalam cm (×10)' }));
    await waitFor(() => expect(api.requestQuote).toHaveBeenCalledTimes(1));
    expect(api.requestQuote.mock.calls[0]?.[0]).toMatchObject({ scaleFactorBp: 100_000, nozzleMm: 0.4 });
    expect(screen.queryByText(/Sisi terpanjang model ini/)).toBeNull();
    // The preview follows the corrected size.
    expect(pipeline.previewModel).toHaveBeenLastCalledWith('kecil.stl', expect.anything(), [0, 0, 0], 10);
  });

  it('shows the slicing phases, then weight, time and the provisional price', async () => {
    const user = userEvent.setup();
    await startQuote(user);
    expect(api.requestQuote.mock.calls[0]?.[0]).toMatchObject({
      materialCode: 'PLA',
      presetCode: 'standar',
      scaleFactorBp: 10_000,
      rotationDeg: [0, 0, 0],
    });

    act(() => lastStream()?.handlers.onProgress({ phase: 'analyze', pct: 30 }));
    expect(inResults('Memeriksa mesh dan slicing')).toBeTruthy();
    expect(inResults('30%')).toBeTruthy();
    expect(within(results()).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '30');

    act(() => lastStream()?.handlers.onDone(result()));
    expect(inResults('41')).toBeTruthy();
    expect(inResults('2 j 18 m')).toBeTruthy();
    expect(inResults('Rp 38.500')).toBeTruthy();
    expect(inResults('Harga sementara')).toBeTruthy();
    // The date is the price's validity, not the link's.
    expect(inResults(/^Harga berlaku sampai/)).toBeTruthy();
    expect(screen.getByText(/Tambahkan item ini ke keranjang/)).toBeTruthy();
    expect(within(results()).getByRole('status').textContent).toBe(
      'Berat 41 gram, waktu mesin 2 jam 18 menit, harga Rp 38.500',
    );
    expect(window.location.search).toBe(`?q=${JOB_A}&o=:1`);
  });

  it('asks for a new slice when the preset changes, without the result block changing size', async () => {
    const user = userEvent.setup();
    await startQuote(user);
    act(() => lastStream()?.handlers.onDone(result()));
    const block = results();
    const before = block.className;

    api.requestQuote.mockResolvedValueOnce(JOB_B);
    await user.click(screen.getByRole('radio', { name: /Detail/ }));

    expect(inResults('Meminta slicing')).toBeTruthy();
    await waitFor(() => expect(api.requestQuote).toHaveBeenCalledTimes(2));
    expect(api.requestQuote.mock.calls[1]?.[0]).toMatchObject({ presetCode: 'detail' });
    await waitFor(() => expect(lastStream()?.jobId).toBe(JOB_B));
    expect(results()).toBe(block);
    expect(results().className).toBe(before);
    expect(results().className).toMatch(/\bh-\[\d+px\]/);
  });

  it('re-reads only the price for a colour or quantity, without slicing again', async () => {
    const user = userEvent.setup();
    await startQuote(user);
    act(() => lastStream()?.handlers.onDone(result()));
    api.readQuote.mockResolvedValue({ state: 'done', result: result({ priceIdr: 41_000 }) });

    expect(screen.queryByRole('button', { name: 'Ubah di pelat' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Warna: Hijau' }));
    const colorDialog = screen.getByRole('dialog', { name: 'Warna' });
    await user.click(within(colorDialog).getByRole('radio', { name: 'Merah' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await waitFor(() =>
      expect(api.readQuote).toHaveBeenLastCalledWith(
        JOB_A,
        { filamentId: 'f-merah', quantity: 1 },
        expect.anything(),
      ),
    );
    expect(await findInResults('Rp 41.000')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Warna: Merah' }));
    expect(screen.getByText('Harga mengikuti warna yang kamu pilih.')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Tambah jumlah' }));
    await waitFor(() =>
      expect(api.readQuote).toHaveBeenLastCalledWith(
        JOB_A,
        { filamentId: 'f-merah', quantity: 2 },
        expect.anything(),
      ),
    );
    // Colour and quantity travel in the URL next to the job, for a reload.
    await waitFor(() => expect(window.location.search).toBe(`?q=${JOB_A}&o=f-merah:2`));
    expect(api.requestQuote).toHaveBeenCalledTimes(1);
  });

  it('switches material from the separate Material dock modal and slices again', async () => {
    const user = userEvent.setup();
    await startQuote(user);
    act(() => lastStream()?.handlers.onDone(result()));

    await user.click(screen.getByRole('button', { name: 'Material: PLA' }));
    const materialDialog = screen.getByRole('dialog', { name: 'Material' });
    expect(within(materialDialog).queryByRole('radio', { name: 'Hijau' })).toBeNull();
    api.requestQuote.mockResolvedValueOnce(JOB_B);
    await user.click(within(materialDialog).getByRole('radio', { name: 'PETG' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await waitFor(() => expect(api.requestQuote).toHaveBeenCalledTimes(2));
    expect(api.requestQuote.mock.calls[1]?.[0]).toMatchObject({ materialCode: 'PETG' });
  });

  it('shows multi-colour slot swatches on the stage for painted models and updates preview/price per slot', async () => {
    const user = userEvent.setup();
    const g1 = { dispose: vi.fn(), uuid: 'g1', getAttribute: () => ({ count: 300 }) };
    const g2 = { dispose: vi.fn(), uuid: 'g2', getAttribute: () => ({ count: 60 }) };
    pipeline.previewModel.mockImplementationOnce((name: string, _g: unknown, _r: unknown, scale: number) => ({
      name,
      geometry: g1,
      sizeMm: [20 * scale, 20 * scale, 20 * scale],
      volumeMm3: 0,
      parts: [
        { geometry: g1, slot: 0 },
        { geometry: g2, slot: 1 },
      ],
      slotCount: 2,
      slotColors: ['#3a894b', '#c62f2a'],
      paintSimplified: false,
    }));
    pipeline.sourcesFrom.mockResolvedValueOnce([
      {
        name: 'naga.3mf',
        source: {
          ...source('naga.3mf').source,
          painted: true,
        },
      },
    ]);

    renderWorkspace();
    await tickRights(user);
    fireEvent.drop(screen.getByRole('region', { name: 'Area unggah' }), {
      dataTransfer: { types: ['Files'], files: [new File(['pk'], 'naga.3mf')] },
    });
    await waitFor(() => expect(api.streamQuote).toHaveBeenCalled());
    act(() => lastStream()?.handlers.onDone(result()));
    api.readQuote.mockClear();
    api.readQuote.mockResolvedValue({ state: 'done', result: result({ priceIdr: 41_000 }) });

    // Multi-colour note on stage and two slot swatch triggers (slot 1: Hijau, slot 2: Merah).
    expect(screen.getByText('Slicing & harga memakai AMS multi-warna per slot.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Warna slot 2: Merah' }));
    const slot2Dialog = screen.getByRole('dialog', { name: 'Warna · Slot 2' });
    await user.click(within(slot2Dialog).getByRole('radio', { name: 'Hijau' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Warna slot 2: Hijau' })).toBeTruthy();
    await waitFor(() =>
      expect(api.readQuote).toHaveBeenLastCalledWith(
        JOB_A,
        { filamentId: undefined, filamentIds: ['f-hijau', 'f-hijau'], quantity: 1 },
        expect.anything(),
      ),
    );

    // Primary slot (slot 1) sets both filamentId and filamentIds and updates URL &o=.
    await user.click(screen.getByRole('button', { name: 'Warna slot 1: Hijau' }));
    const slot1Dialog = screen.getByRole('dialog', { name: 'Warna · Slot 1' });
    await user.click(within(slot1Dialog).getByRole('radio', { name: 'Merah' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(api.readQuote).toHaveBeenLastCalledWith(
        JOB_A,
        { filamentId: 'f-merah', filamentIds: ['f-merah', 'f-hijau'], quantity: 1 },
        expect.anything(),
      ),
    );
    await waitFor(() => expect(window.location.search).toBe(`?q=${JOB_A}&o=f-merah~f-hijau:1`));
    expect(api.requestQuote).toHaveBeenCalledTimes(1);
  });

  it('displays per-slot filament weights for AMS multi-colour results', async () => {
    const user = userEvent.setup();
    await startQuote(user);
    act(() =>
      lastStream()?.handlers.onDone(
        result({
          weightG: 26.62,
          slotCount: 2,
          slotWeightsG: [16.47, 10.15],
        }),
      ),
    );
    expect(await findInResults('Slot 1: 16,5 g · Slot 2: 10,2 g')).toBeTruthy();
  });

  it('gives a model that needs review its reason and "kami tinjau", without a price', async () => {
    const user = userEvent.setup();
    await startQuote(user);
    act(() =>
      lastStream()?.handlers.onDone(
        result({
          status: 'MANUAL_REVIEW',
          checks: [check('mesh_health', 'MANUAL_REVIEW')],
          weightG: null,
          printTimeSeconds: null,
          priceIdr: undefined,
          reason: 'Mesh tidak tertutup dan tidak bisa diperbaiki otomatis.',
        }),
      ),
    );
    const block = results();
    expect(inResults('Perlu ditinjau')).toBeTruthy();
    expect(inResults('Mesh berlubang dan tidak bisa diperbaiki otomatis')).toBeTruthy();
    expect(inResults('Kami tinjau manual sebelum memberi harga.')).toBeTruthy();
    expect(within(block).queryByText(/^Rp /)).toBeNull();
  });

  it('gives a rejected model its reason and a way to upload again', async () => {
    const user = userEvent.setup();
    const { input } = await (async () => {
      const view = renderWorkspace();
      await tickRights(user);
      fireEvent.change(view.input, { target: { files: [new File(['x'], 'rusak.stl')] } });
      await waitFor(() => expect(api.streamQuote).toHaveBeenCalled());
      return view;
    })();
    act(() =>
      lastStream()?.handlers.onDone(
        result({
          status: 'REJECT',
          checks: [check('file_valid', 'REJECT')],
          weightG: null,
          printTimeSeconds: null,
          priceIdr: undefined,
        }),
      ),
    );
    const block = results();
    expect(inResults('Tidak bisa dicetak')).toBeTruthy();
    expect(inResults('File tidak terbaca sebagai model 3D')).toBeTruthy();
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    await user.click(within(block).getByRole('button', { name: 'Unggah ulang' }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('offers "Skala ke X %" for a model that is too large, and slices at that scale', async () => {
    const user = userEvent.setup();
    await startQuote(user);
    act(() =>
      lastStream()?.handlers.onDone(
        result({
          status: 'WARN',
          checks: [check('dimensions_vs_printer', 'WARN', { needs_scale: true, max_scale: 0.8413 })],
          weightG: null,
          printTimeSeconds: null,
          priceIdr: undefined,
        }),
      ),
    );
    expect(inResults('Belum ada harga: atur skala atau orientasinya dulu.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Skala ke 84,13 %' }));
    await waitFor(() => expect(api.requestQuote).toHaveBeenCalledTimes(2));
    expect(api.requestQuote.mock.calls[1]?.[0]).toMatchObject({ scaleFactorBp: 8_413 });
  });

  it('suggests automatic orientation when the model fits once turned', async () => {
    const user = userEvent.setup();
    await startQuote(user);
    act(() =>
      lastStream()?.handlers.onDone(
        result({
          status: 'WARN',
          checks: [check('dimensions_vs_printer', 'WARN', { requires_reorientation: true })],
          weightG: null,
          printTimeSeconds: null,
          priceIdr: undefined,
        }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Putar otomatis' }));
    await waitFor(() => expect(api.requestQuote).toHaveBeenCalledTimes(2));
    expect(api.requestQuote.mock.calls[1]?.[0]).toMatchObject({ rotationDeg: [90, 0, 0] });
  });

  it('reconnects to a job still slicing after a reload, from ?q=, without the 3D preview', async () => {
    window.history.replaceState(null, '', `/unggah?q=${JOB_A}`);
    api.readQuote.mockResolvedValue({ state: 'active', progress: { phase: 'analyze', pct: 30 } });
    renderWorkspace();

    await waitFor(() =>
      expect(api.streamQuote).toHaveBeenCalledWith(JOB_A, expect.anything(), expect.anything()),
    );
    expect(api.readQuote).toHaveBeenCalledWith(JOB_A, { quantity: 1 }, expect.anything());
    expect(inResults('Memeriksa mesh dan slicing')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pilih file lagi untuk melihat model' })).toBeTruthy();
    expect(api.uploadModel).not.toHaveBeenCalled();

    act(() => lastStream()?.handlers.onDone(result()));
    expect(inResults('Rp 38.500')).toBeTruthy();
    expect(window.location.search).toBe(`?q=${JOB_A}&o=:1`);
  });

  it('restores the colour, quantity and slice settings after a reload, and re-quotes them on a re-pick', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', `/unggah?q=${JOB_A}&o=f-bening:3`);
    const request = {
      materialCode: 'PETG',
      presetCode: 'detail',
      scaleFactorBp: 15_000,
      rotationDeg: [90, 0, 0],
    };
    api.readQuote.mockResolvedValue({ state: 'done', result: result({ priceIdr: 99_000 }), request });
    const { input } = renderWorkspace();

    // The price the customer chose: their colour and quantity, not the cheapest colour x 1.
    expect(await findInResults('Rp 99.000')).toBeTruthy();
    expect(api.readQuote).toHaveBeenCalledWith(
      JOB_A,
      { filamentId: 'f-bening', quantity: 3 },
      expect.anything(),
    );
    expect(inResults('untuk 3 pcs')).toBeTruthy();
    expect(window.location.search).toBe(`?q=${JOB_A}&o=f-bening:3`);

    await tickRights(user);
    vi.spyOn(input, 'click').mockImplementation(() => {});
    await user.click(screen.getByRole('button', { name: 'Pilih file lagi untuk melihat model' }));
    fireEvent.change(input, { target: { files: [new File(['solid'], 'kubus.stl')] } });

    await waitFor(() => expect(api.requestQuote).toHaveBeenCalledTimes(1));
    expect(api.requestQuote.mock.calls[0]?.[0]).toMatchObject(request);
    expect(screen.getByRole('radio', { name: /Detail/ })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('button', { name: 'Material: PETG' }));
    expect(screen.getByRole('radio', { name: 'PETG' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('button', { name: 'Warna: Bening' }));
    expect(screen.getByRole('radio', { name: 'Bening' })).toHaveAttribute('aria-checked', 'true');
  });

  it('restores all multi-slot AMS colours and quantity after a reload from ?o=id1~id2:qty', async () => {
    window.history.replaceState(null, '', `/unggah?q=${JOB_A}&o=f-merah~f-hijau:2`);
    api.readQuote.mockResolvedValue({
      state: 'done',
      result: result({ priceIdr: 84_000, slotCount: 2, slotWeightsG: [16.5, 10.2] }),
      request: {
        materialCode: 'PLA',
        presetCode: 'standar',
        scaleFactorBp: 10_000,
        rotationDeg: null,
      },
    });
    renderWorkspace();

    expect(await findInResults('Rp 84.000')).toBeTruthy();
    expect(api.readQuote).toHaveBeenCalledWith(
      JOB_A,
      { filamentId: 'f-merah', filamentIds: ['f-merah', 'f-hijau'], quantity: 2 },
      expect.anything(),
    );
    expect(window.location.search).toBe(`?q=${JOB_A}&o=f-merah~f-hijau:2`);
  });

  it('lets "Coba lagi" read a restored job again when reading it failed', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', `/unggah?q=${JOB_A}`);
    api.readQuote
      .mockRejectedValueOnce(new api.WorkspaceError('unknown', 500))
      .mockResolvedValue({ state: 'done', result: result() });
    renderWorkspace();

    await user.click(await within(results()).findByRole('button', { name: 'Coba lagi' }));

    await waitFor(() => expect(api.readQuote).toHaveBeenCalledTimes(2));
    expect(await findInResults('Rp 38.500')).toBeTruthy();
    expect(api.requestQuote).not.toHaveBeenCalled();
  });

  it('asks for the same quote again when a finished job has expired and the file is still here', async () => {
    const user = userEvent.setup();
    await startQuote(user);
    act(() => lastStream()?.handlers.onDone(result()));
    api.readQuote.mockResolvedValueOnce(null);

    await user.click(screen.getByRole('button', { name: 'Warna: Hijau' }));
    await user.click(screen.getByRole('radio', { name: 'Merah' }));
    await waitFor(() => expect(api.requestQuote).toHaveBeenCalledTimes(2));
    expect(api.requestQuote.mock.calls[1]?.[0]).toEqual(api.requestQuote.mock.calls[0]?.[0]);
  });

  it('says a result is no longer available after a reload when the file is gone', async () => {
    window.history.replaceState(null, '', `/unggah?q=${JOB_A}`);
    api.readQuote.mockResolvedValue(null);
    renderWorkspace();

    expect(await findInResults(/Hasil ini tidak tersedia lagi/)).toBeTruthy();
    expect(api.requestQuote).not.toHaveBeenCalled();
  });

  it('maps an upload failure code to a message with a retry', async () => {
    const user = userEvent.setup();
    api.uploadModel.mockRejectedValueOnce(new api.WorkspaceError('rate_limited', 429));
    renderWorkspace();
    await tickRights(user);
    fireEvent.drop(screen.getByRole('region', { name: 'Area unggah' }), {
      dataTransfer: { types: ['Files'], files: [new File(['solid'], 'kubus.stl')] },
    });

    expect(await findInResults(/Terlalu banyak permintaan dalam satu jam/)).toBeTruthy();
    await user.click(within(results()).getByRole('button', { name: 'Coba lagi' }));
    await waitFor(() => expect(api.uploadModel).toHaveBeenCalledTimes(2));
  });

  it('adds a priced uploaded model to the cart when modelFileId and sliceResultId exist', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/cart') {
        return new Response(
          JSON.stringify({
            items: [],
            itemCount: 1,
            subtotalIdr: 38_500,
            provisional: true,
            checkoutBlockedReasons: [],
          }),
          { status: 201 },
        );
      }
      return new Response(JSON.stringify({ user: { id: 'anon-1', isAnonymous: true } }), {
        status: 200,
      });
    });
    await startQuote(user);
    act(() =>
      lastStream()?.handlers.onDone(
        result({
          modelFileId: '00000000-0000-4000-8000-000000000001',
          sliceResultId: '00000000-0000-4000-8000-000000000002',
        }),
      ),
    );

    const addBtn = await screen.findByRole('button', { name: 'Tambah ke keranjang' });
    await user.click(addBtn);
    await waitFor(() => expect(screen.getByText('Masuk ke keranjang.')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith('/api/cart', expect.objectContaining({ method: 'POST' }));
    expect(screen.getByRole('link', { name: 'Lihat keranjang' }).getAttribute('href')).toBe('/id/keranjang');
    fetchMock.mockRestore();
  });
});
