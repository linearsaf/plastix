import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import { HomeWorkbench } from './home-workbench.tsx';

const loader = vi.hoisted(() => {
  class ModelLoadError extends Error {
    readonly code: string;
    constructor(code: string) {
      super(code);
      this.name = 'ModelLoadError';
      this.code = code;
    }
  }
  return { loadModel: vi.fn(), ModelLoadError, dispose: vi.fn() };
});

const navigation = vi.hoisted(() => ({ push: vi.fn(), handOff: vi.fn() }));

vi.mock('@/i18n/navigation.ts', () => ({
  useRouter: () => ({ push: navigation.push }),
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={String(href)} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/lib/workspace/file-store.ts', () => ({ handOffFiles: navigation.handOff }));

vi.mock('@/lib/load-model.ts', () => ({
  loadModel: loader.loadModel,
  ModelLoadError: loader.ModelLoadError,
  MAX_MODEL_BYTES: 104857600,
}));

/** What loadModel resolves with, minus the geometry work: one part in one slot unless told otherwise. */
function loaded(
  name: string,
  sizeMm: [number, number, number],
  dispose: () => void = vi.fn(),
  slots: { slotCount?: number; slotColors?: (string | undefined)[] } = {},
) {
  const geometry = { dispose };
  const slotCount = slots.slotCount ?? 1;
  return {
    name,
    geometry,
    sizeMm,
    volumeMm3: sizeMm[0] * sizeMm[1] * sizeMm[2],
    parts: Array.from({ length: slotCount }, (_, slot) => ({
      geometry: { dispose: vi.fn(), getAttribute: () => undefined },
      slot,
    })),
    slotCount,
    slotColors: slots.slotColors ?? Array.from({ length: slotCount }, () => undefined),
    paintSimplified: false,
  };
}

function renderWorkbench() {
  const view = render(
    <NextIntlClientProvider locale="id" messages={id}>
      <HomeWorkbench hero={<h1>Hero</h1>} />
    </NextIntlClientProvider>,
  );
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { ...view, input };
}

/** Loads the multi-colour sample from the stage: the one file the homepage still reads itself. */
async function loadSample() {
  const stage = screen.getByRole('region', { name: 'Pelat cetak' });
  fireEvent.click(within(stage).getByRole('button', { name: 'Coba file contoh multi-warna' }));
  // Let the sample's fetch settle before the next step.
  await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('HomeWorkbench', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array([80, 75, 3, 4]))),
    );
    loader.loadModel.mockReset();
    loader.dispose.mockReset();
    navigation.push.mockReset();
    navigation.handOff.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders the hero, the plate and the configurator in one workbench', () => {
    renderWorkbench();

    expect(screen.getByRole('heading', { level: 1, name: 'Hero' })).toBeTruthy();
    expect(screen.getByRole('img', { name: /pelat/i })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Konfigurasi cetak' })).toBeTruthy();
  });

  it('keeps one hidden model file input that "Pilih file" opens', async () => {
    const user = userEvent.setup();
    const { input } = renderWorkbench();
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});

    expect(input.accept).toBe('.stl,.3mf,.obj');
    expect(input.hidden).toBe(true);

    await user.click(within(screen.getByRole('region', { name: 'Konfigurasi cetak' })).getByRole('button'));

    expect(click).toHaveBeenCalledTimes(1);
  });

  it('opens the same file picker from the "Punya file? Unggah" door as from "Pilih file"', async () => {
    const user = userEvent.setup();
    const { input } = renderWorkbench();
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});

    await user.click(screen.getByRole('button', { name: 'Punya file? Unggah' }));

    expect(click).toHaveBeenCalledTimes(1);
  });

  it('puts the two doors before the stage', () => {
    renderWorkbench();
    const door = screen.getByRole('link', { name: 'Belum punya? Buka library' });
    const stage = screen.getByRole('region', { name: 'Pelat cetak' });

    expect(door.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('takes a chosen file to the upload workspace without reading or uploading it here', () => {
    const file = new File(['solid x'], 'stand-hp-meja.stl');
    const { input } = renderWorkbench();

    fireEvent.change(input, { target: { files: [file] } });

    expect(navigation.handOff).toHaveBeenCalledWith([file]);
    expect(navigation.push).toHaveBeenCalledWith('/unggah');
    expect(loader.loadModel).not.toHaveBeenCalled();
  });

  it('takes a file dropped on the stage to the upload workspace', () => {
    const file = new File(['solid x'], 'pot.stl');
    renderWorkbench();
    const stage = screen.getByRole('region', { name: 'Pelat cetak' });

    fireEvent.drop(stage, { dataTransfer: { types: ['Files'], files: [file] } });

    expect(navigation.handOff).toHaveBeenCalledWith([file]);
    expect(navigation.push).toHaveBeenCalledWith('/unggah');
    expect(loader.loadModel).not.toHaveBeenCalled();
  });

  it('frees the previous geometry when a new model replaces it', async () => {
    const first = vi.fn();
    loader.loadModel
      .mockResolvedValueOnce(loaded('a.stl', [1, 1, 1], first))
      .mockResolvedValueOnce(loaded('b.stl', [2, 2, 2]));
    renderWorkbench();
    const stage = screen.getByRole('region', { name: 'Pelat cetak' });

    await loadSample();
    await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · a.stl')).toBeTruthy());
    await loadSample();
    await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · b.stl')).toBeTruthy());

    expect(first).toHaveBeenCalled();
  });

  it('frees every part geometry of a multi-colour model when it is replaced', async () => {
    const multi = loaded('a.3mf', [1, 1, 1], vi.fn(), { slotCount: 3 });
    loader.loadModel.mockResolvedValueOnce(multi).mockResolvedValueOnce(loaded('b.stl', [2, 2, 2]));
    renderWorkbench();
    const stage = screen.getByRole('region', { name: 'Pelat cetak' });

    await loadSample();
    await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · a.3mf')).toBeTruthy());
    await loadSample();
    await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · b.stl')).toBeTruthy());

    for (const part of multi.parts) expect(part.geometry.dispose).toHaveBeenCalledTimes(1);
  });

  describe('a second file chosen while the first is still parsing', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    async function pickTwo() {
      await loadSample();
      await loadSample();
    }

    const fastModel = (dispose: () => void) => loaded('fast.stl', [20, 30, 40], dispose);

    it('keeps the latest file when the slow first load resolves last, and frees the stale geometry', async () => {
      const slow = deferred<unknown>();
      const slowDispose = vi.fn();
      const fastDispose = vi.fn();
      loader.loadModel.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(fastModel(fastDispose));
      renderWorkbench();
      const stage = screen.getByRole('region', { name: 'Pelat cetak' });

      await pickTwo();
      await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · fast.stl')).toBeTruthy());
      expect(loader.loadModel).toHaveBeenCalledTimes(2);

      slow.resolve(loaded('slow.stl', [1, 2, 3], slowDispose));
      await waitFor(() => expect(slowDispose).toHaveBeenCalledTimes(1));

      expect(within(stage).getByText('Pratinjau lokal · fast.stl')).toBeTruthy();
      expect(within(stage).queryByText('Pratinjau lokal · slow.stl')).toBeNull();
      expect(screen.getByRole('status').textContent).toBe(
        'fast.stl dimuat — 20 × 30 × 40 mm. Harga dihitung setelah slicing.',
      );
      expect(fastDispose).not.toHaveBeenCalled();
    });

    it('frees every part geometry of a stale multi-colour result', async () => {
      const slow = deferred<unknown>();
      loader.loadModel.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(fastModel(vi.fn()));
      renderWorkbench();
      const stage = screen.getByRole('region', { name: 'Pelat cetak' });

      await pickTwo();
      await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · fast.stl')).toBeTruthy());
      const stale = loaded('slow.3mf', [1, 2, 3], vi.fn(), { slotCount: 3 });
      slow.resolve(stale);

      await waitFor(() => expect(stale.parts[0]?.geometry.dispose).toHaveBeenCalledTimes(1));
      for (const part of stale.parts) expect(part.geometry.dispose).toHaveBeenCalledTimes(1);
    });

    it('ignores a stale error from the slow first load', async () => {
      const slow = deferred<unknown>();
      loader.loadModel.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(fastModel(vi.fn()));
      renderWorkbench();
      const stage = screen.getByRole('region', { name: 'Pelat cetak' });

      await pickTwo();
      await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · fast.stl')).toBeTruthy());

      slow.reject(new loader.ModelLoadError('parse-failed'));
      // Let the rejection settle through acceptFile's catch/finally.
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(screen.queryByRole('alert')).toBeNull();
      expect(within(stage).getByText('Pratinjau lokal · fast.stl')).toBeTruthy();
      expect(screen.getByRole('status').textContent).toContain('fast.stl dimuat');
    });
  });

  it('shows why a file could not be loaded, next to the plate', async () => {
    loader.loadModel.mockRejectedValue(new loader.ModelLoadError('unsupported-format'));
    renderWorkbench();

    await loadSample();

    const alert = await screen.findByRole('alert');
    expect(within(screen.getByRole('region', { name: 'Pelat cetak' })).getByRole('alert')).toBe(alert);
    expect(alert.textContent).toContain('kotak-tutup-2-bagian.3mf belum bisa dibuka di sini');
    // The sample stays on the plate and in the panel.
    expect(screen.getByRole('region', { name: 'Konfigurasi cetak' }).textContent).toContain('6/6 lolos');
  });

  describe('filament colours', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('loads the multi-colour sample from the stage, as a visitor file with one chip per part', async () => {
      const user = userEvent.setup();
      const fetchSample = vi.fn(async () => new Response(new Uint8Array([80, 75, 3, 4])));
      vi.stubGlobal('fetch', fetchSample);
      loader.loadModel.mockResolvedValue(
        loaded('kotak-tutup-2-bagian.3mf', [139.6, 49.6, 30], vi.fn(), { slotCount: 2 }),
      );
      renderWorkbench();
      const stage = screen.getByRole('region', { name: 'Pelat cetak' });

      await user.click(within(stage).getByRole('button', { name: 'Coba file contoh multi-warna' }));

      await waitFor(() =>
        expect(within(stage).getByText('Pratinjau lokal · kotak-tutup-2-bagian.3mf')).toBeTruthy(),
      );
      expect(fetchSample).toHaveBeenCalledWith('/samples/kotak-tutup-2-bagian.3mf');
      const file = loader.loadModel.mock.calls[0]?.[0] as File;
      expect(file.name).toBe('kotak-tutup-2-bagian.3mf');
      expect(within(stage).getAllByRole('button', { name: /^Slot \d/ })).toHaveLength(2);
      // Like any visitor file, its price waits for slicing.
      expect(
        within(screen.getByRole('region', { name: 'Konfigurasi cetak' })).getByText('Harga / unit')
          .parentElement?.textContent,
      ).toContain('—');
    });

    it('collapses to slot 1 for ABS and restores the PLA slot colours on the way back', async () => {
      const user = userEvent.setup();
      loader.loadModel.mockResolvedValue(loaded('kotak.3mf', [139.6, 49.6, 30], vi.fn(), { slotCount: 2 }));
      renderWorkbench();
      const stage = screen.getByRole('region', { name: 'Pelat cetak' });
      const panel = screen.getByRole('region', { name: 'Konfigurasi cetak' });

      await loadSample();
      await waitFor(() => expect(within(stage).getAllByRole('button', { name: /^Slot \d/ })).toHaveLength(2));
      await user.click(within(stage).getByRole('button', { name: /^Slot 2/ }));
      await user.click(within(stage).getByRole('radio', { name: 'Oranye' }));
      expect(within(stage).getByRole('button', { name: 'Slot 2: Oranye' })).toBeTruthy();

      await user.click(within(panel).getByRole('radio', { name: 'ABS' }));
      expect(within(stage).getAllByRole('button', { name: /^Slot \d/ })).toHaveLength(1);
      expect(within(stage).getByText(/ABS dicetak satu warna/)).toBeTruthy();

      await user.click(within(panel).getByRole('radio', { name: 'PLA' }));
      expect(within(stage).getByRole('button', { name: 'Slot 1: Hijau' })).toBeTruthy();
      expect(within(stage).getByRole('button', { name: 'Slot 2: Oranye' })).toBeTruthy();
    });
  });
});
