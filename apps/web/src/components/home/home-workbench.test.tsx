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

vi.mock('@/lib/load-model.ts', () => ({
  loadModel: loader.loadModel,
  ModelLoadError: loader.ModelLoadError,
  MAX_MODEL_BYTES: 104857600,
}));

function renderWorkbench() {
  const view = render(
    <NextIntlClientProvider locale="id" messages={id}>
      <HomeWorkbench hero={<h1>Hero</h1>} />
    </NextIntlClientProvider>,
  );
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { ...view, input };
}

describe('HomeWorkbench', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    loader.loadModel.mockReset();
    loader.dispose.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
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

  it('loads a chosen file and puts its name and size in the panel and on the stage', async () => {
    const file = new File(['solid x'], 'stand-hp-meja.stl');
    loader.loadModel.mockResolvedValue({
      name: 'stand-hp-meja.stl',
      geometry: { dispose: loader.dispose },
      sizeMm: [70, 80, 77.18],
      volumeMm3: 57_750,
    });
    const { input } = renderWorkbench();

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'stand-hp-meja.stl dimuat — 70 × 80 × 77,2 mm. Harga dihitung setelah slicing.',
      ),
    );
    expect(loader.loadModel).toHaveBeenCalledWith(
      file,
      expect.objectContaining({ onProgress: expect.any(Function) }),
    );
    const stage = screen.getByRole('region', { name: 'Pelat cetak' });
    expect(within(stage).getByText('Pratinjau lokal · stand-hp-meja.stl')).toBeTruthy();
    expect(screen.getByRole('img', { name: /stand-hp-meja\.stl, 70 × 80 × 77,2 mm/ })).toBeTruthy();
  });

  it('hands a file dropped on the stage to the same loader', async () => {
    const file = new File(['solid x'], 'pot.stl');
    loader.loadModel.mockResolvedValue({
      name: 'pot.stl',
      geometry: { dispose: loader.dispose },
      sizeMm: [60, 60, 90],
      volumeMm3: 100_000,
    });
    renderWorkbench();
    const stage = screen.getByRole('region', { name: 'Pelat cetak' });

    fireEvent.drop(stage, { dataTransfer: { types: ['Files'], files: [file] } });

    await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · pot.stl')).toBeTruthy());
    expect(loader.loadModel).toHaveBeenCalledWith(file, expect.anything());
  });

  it('frees the previous geometry when a new model replaces it', async () => {
    const first = vi.fn();
    loader.loadModel
      .mockResolvedValueOnce({ name: 'a.stl', geometry: { dispose: first }, sizeMm: [1, 1, 1], volumeMm3: 1 })
      .mockResolvedValueOnce({
        name: 'b.stl',
        geometry: { dispose: vi.fn() },
        sizeMm: [2, 2, 2],
        volumeMm3: 8,
      });
    const { input } = renderWorkbench();
    const stage = screen.getByRole('region', { name: 'Pelat cetak' });

    fireEvent.change(input, { target: { files: [new File(['a'], 'a.stl')] } });
    await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · a.stl')).toBeTruthy());
    fireEvent.change(input, { target: { files: [new File(['b'], 'b.stl')] } });
    await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · b.stl')).toBeTruthy());

    expect(first).toHaveBeenCalled();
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

    function pickTwo(input: HTMLInputElement) {
      fireEvent.change(input, { target: { files: [new File(['a'], 'slow.stl')] } });
      fireEvent.change(input, { target: { files: [new File(['b'], 'fast.stl')] } });
    }

    const fastModel = (dispose: () => void) => ({
      name: 'fast.stl',
      geometry: { dispose },
      sizeMm: [20, 30, 40],
      volumeMm3: 24_000,
    });

    it('keeps the latest file when the slow first load resolves last, and frees the stale geometry', async () => {
      const slow = deferred<unknown>();
      const slowDispose = vi.fn();
      const fastDispose = vi.fn();
      loader.loadModel.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(fastModel(fastDispose));
      const { input } = renderWorkbench();
      const stage = screen.getByRole('region', { name: 'Pelat cetak' });

      pickTwo(input);
      await waitFor(() => expect(within(stage).getByText('Pratinjau lokal · fast.stl')).toBeTruthy());
      expect(loader.loadModel).toHaveBeenCalledTimes(2);

      slow.resolve({ name: 'slow.stl', geometry: { dispose: slowDispose }, sizeMm: [1, 2, 3], volumeMm3: 6 });
      await waitFor(() => expect(slowDispose).toHaveBeenCalledTimes(1));

      expect(within(stage).getByText('Pratinjau lokal · fast.stl')).toBeTruthy();
      expect(within(stage).queryByText('Pratinjau lokal · slow.stl')).toBeNull();
      expect(screen.getByRole('status').textContent).toBe(
        'fast.stl dimuat — 20 × 30 × 40 mm. Harga dihitung setelah slicing.',
      );
      expect(fastDispose).not.toHaveBeenCalled();
    });

    it('ignores a stale error from the slow first load', async () => {
      const slow = deferred<unknown>();
      loader.loadModel.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(fastModel(vi.fn()));
      const { input } = renderWorkbench();
      const stage = screen.getByRole('region', { name: 'Pelat cetak' });

      pickTwo(input);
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
    const { input } = renderWorkbench();

    fireEvent.change(input, { target: { files: [new File(['x'], 'cube.step')] } });

    const alert = await screen.findByRole('alert');
    expect(within(screen.getByRole('region', { name: 'Pelat cetak' })).getByRole('alert')).toBe(alert);
    expect(alert.textContent).toContain('cube.step belum bisa dibuka di sini');
    // The sample stays on the plate and in the panel.
    expect(screen.getByRole('region', { name: 'Konfigurasi cetak' }).textContent).toContain('6/6 lolos');
  });
});
