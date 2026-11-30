import { fireEvent, render, screen, within } from '@testing-library/react';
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

  it('leaves one upload CTA: the panel button, none in the stage HUD', () => {
    renderWorkbench();
    const stage = screen.getByRole('region', { name: 'Pelat cetak' });

    expect(within(stage).queryByRole('button', { name: /Pilih file|Tarik STL/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Unggah File 3D' })).toHaveLength(1);
  });

  it('opens the stage in Light Studio mode', () => {
    renderWorkbench();

    expect(screen.getByRole('region', { name: 'Pelat cetak' }).getAttribute('data-stage-mode')).toBe('light');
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

  it('offers no sample-file link on the plate and no colour readout in the panel', () => {
    renderWorkbench();

    expect(screen.queryByRole('button', { name: 'Coba file contoh multi-warna' })).toBeNull();
    expect(screen.queryByText(/^Warna Â· /)).toBeNull();
  });

  it('shows the sample in the filaments its file was painted with, until a slot gets a stock colour', async () => {
    const user = userEvent.setup();
    renderWorkbench();
    const stage = screen.getByRole('region', { name: 'Pelat cetak' });

    expect(within(stage).getByRole('button', { name: /Slot 1.*Biru Es Silk/ })).toBeTruthy();
    expect(within(stage).getByRole('button', { name: /Slot 3.*Merah Silk/ })).toBeTruthy();

    await user.click(within(stage).getByRole('button', { name: /Slot 1/ }));
    await user.click(screen.getByRole('radio', { name: /Hijau/ }));

    expect(within(stage).getByRole('button', { name: /Slot 1.*Hijau/ })).toBeTruthy();
    expect(within(stage).getByRole('button', { name: /Slot 3.*Merah Silk/ })).toBeTruthy();
  });
});
