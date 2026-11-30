import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoadedModel } from '@/lib/load-model.ts';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { PlateStage, type PlateStageProps } from './plate-stage.tsx';

const geometry = new BufferGeometry();
const model: LoadedModel = {
  name: 'braket-rak.stl',
  geometry,
  sizeMm: [120, 40, 18.4],
  volumeMm3: 21_000,
  parts: [{ geometry, slot: 0 }],
  slotCount: 1,
  slotColors: [undefined],
  paintSimplified: false,
};

/** A two-part model, one part per AMS slot (like kotak-tutup-2-bagian.3mf). */
const twoPart: LoadedModel = {
  ...model,
  name: 'kotak-tutup-2-bagian.3mf',
  sizeMm: [139.6, 49.6, 30],
  parts: [
    { geometry: new BufferGeometry(), slot: 0 },
    { geometry: new BufferGeometry(), slot: 1 },
  ],
  slotCount: 2,
  slotColors: [undefined, undefined],
};

function renderStage(props: Partial<PlateStageProps> = {}, locale: 'id' | 'en' = 'id') {
  const handlers = {
    onFile: vi.fn(),
    onChooseFile: vi.fn(),
    onDismissError: vi.fn(),
    onSlotChange: vi.fn(),
    onTryMulticolor: vi.fn(),
  };
  const view = render(
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      <PlateStage material="pla" slots={['pla-hijau']} {...handlers} {...props} />
    </NextIntlClientProvider>,
  );
  return { ...view, ...handlers, stage: screen.getByRole('region', { name: /pelat cetak|print plate/i }) };
}

function filesTransfer(files: File[]) {
  return { types: ['Files'], files, dropEffect: 'none' };
}

describe('PlateStage', () => {
  beforeEach(() => {
    // jsdom has no WebGL: every context request comes back empty, as on a browser without it.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders SVG fallback when WebGL is unavailable', async () => {
    const { container } = renderStage();

    expect(screen.getByRole('img', { name: /pelat/i })).toBeTruthy();
    await waitFor(() => expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledWith('webgl2'));
    expect(container.querySelector('canvas')).toBeNull();
    expect(screen.getByRole('img', { name: /pelat/i })).toBeTruthy();
  });

  it('draws the visitor’s model to scale in the fallback, named in its description', async () => {
    renderStage({ model });

    const plate = await screen.findByRole('img', { name: /braket-rak\.stl/ });
    expect(plate.getAttribute('aria-label')).toContain('120 × 40 × 18,4 mm');
  });

  it('outlines the whole stage while a file is dragged over it and hands the drop to the workbench', () => {
    const { stage, onFile } = renderStage();
    const file = new File(['solid x'], 'stand.stl');

    fireEvent.dragEnter(stage, { dataTransfer: filesTransfer([file]) });

    expect(stage.dataset.dragging).toBe('true');
    expect(within(stage).getByText('Lepas untuk menaruh di pelat')).toBeTruthy();

    fireEvent.drop(stage, { dataTransfer: filesTransfer([file]) });

    expect(onFile).toHaveBeenCalledWith(file);
    expect(stage.dataset.dragging).toBeUndefined();
  });

  it('ignores drags that carry no files', () => {
    const { stage } = renderStage();

    fireEvent.dragEnter(stage, { dataTransfer: { types: ['text/plain'], files: [] } });

    expect(stage.dataset.dragging).toBeUndefined();
  });

  it('clears the outline when the drag leaves the stage', () => {
    const { stage } = renderStage();
    const inner = within(stage).getByRole('img', { name: /pelat/i });

    fireEvent.dragEnter(stage, { dataTransfer: filesTransfer([]) });
    fireEvent.dragEnter(inner, { dataTransfer: filesTransfer([]) });
    fireEvent.dragLeave(inner, { dataTransfer: filesTransfer([]) });
    expect(stage.dataset.dragging).toBe('true');

    fireEvent.dragLeave(stage, { dataTransfer: filesTransfer([]) });
    expect(stage.dataset.dragging).toBeUndefined();
  });

  it('shows a load error near the plate in Indonesian and lets the visitor dismiss it', async () => {
    const user = userEvent.setup();
    const { onDismissError } = renderStage({ error: { code: 'unsupported-format', name: 'cube.step' } });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('cube.step belum bisa dibuka di sini');
    expect(alert.textContent).toContain('STL, 3MF, atau OBJ');

    await user.click(within(alert).getByRole('button', { name: 'Tutup pesan' }));
    expect(onDismissError).toHaveBeenCalledTimes(1);
  });

  it('names the size limit when the file is too large', () => {
    // The 100 MB limit is 104857600 bytes, so sizes read in the same binary megabytes.
    renderStage({ error: { code: 'too-large', name: 'patung.stl', bytes: 157.5 * 1024 * 1024 } }, 'en');

    expect(screen.getByRole('alert').textContent).toContain('patung.stl is 157.5 MB, over the 100 MB limit');
  });

  it('shows the reading progress on the plate while a file loads', () => {
    const { stage } = renderStage({ loading: { name: 'patung.stl', progress: 0.34, phase: 'read' } });

    expect(stage.getAttribute('aria-busy')).toBe('true');
    expect(within(stage).getByText('Membaca file')).toBeTruthy();
    expect(within(stage).getByText('34%')).toBeTruthy();
  });

  it('says the mesh is being parsed once reading is done, without a stale percentage', () => {
    const { stage } = renderStage({ loading: { name: 'patung.stl', progress: 0.9, phase: 'parse' } });

    expect(within(stage).getByText('Mengurai mesh')).toBeTruthy();
    expect(within(stage).queryByText('90%')).toBeNull();
  });

  it('labels the visitor’s file as a local preview and only claims checks it can make', () => {
    const { stage } = renderStage({ model });

    expect(within(stage).getByText('Pratinjau lokal · braket-rak.stl')).toBeTruthy();
    const checks = within(stage).getByRole('list', { name: 'Pemeriksaan otomatis' });
    expect(within(checks).getByText('File valid').parentElement?.textContent).toContain('lolos');
    expect(within(checks).getByText('Muat di pelat').parentElement?.textContent).toContain('lolos');
    expect(within(checks).getByText('Mesh rapat').parentElement?.textContent).toContain('menunggu slicing');
    expect(within(checks).getByText('Slicing sukses').parentElement?.textContent).toContain(
      'menunggu slicing',
    );
  });

  it('fails the plate check for a model larger than the printable area', () => {
    const { stage } = renderStage({ model: { ...model, sizeMm: [250, 40, 30] } });

    const checks = within(stage).getByRole('list', { name: 'Pemeriksaan otomatis' });
    expect(within(checks).getByText('Muat di pelat').parentElement?.textContent).toContain('tidak lolos');
  });

  it('renders the filament colour dock inside the stage and updates the chosen colour', async () => {
    const { stage, onSlotChange } = renderStage();
    const user = userEvent.setup();

    const chips = within(stage).getByRole('group', { name: 'Warna filamen PLA' });
    await user.click(within(chips).getByRole('button', { name: 'Slot 1: Hijau' }));
    await user.click(within(stage).getByRole('radio', { name: 'Hitam' }));

    expect(onSlotChange).toHaveBeenCalledWith(0, 'pla-hitam');
  });

  it('defaults to Light Studio mode and toggles cleanly to Cool Dark mode', async () => {
    const { stage } = renderStage();
    const user = userEvent.setup();

    expect(stage.className).toContain('stage-light');
    await user.click(within(stage).getByRole('button', { name: 'Dark' }));
    expect(stage.className).toContain('stage-dark');
    await user.click(within(stage).getByRole('button', { name: 'Light' }));
    expect(stage.className).toContain('stage-light');
  });

  it('keeps the shared Light/Dark switch in the header, pressed to match the stage', async () => {
    const { stage } = renderStage();
    const user = userEvent.setup();

    expect(within(stage).getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(within(stage).getByRole('button', { name: 'Dark' }));
    expect(within(stage).getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(stage).getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('gives a two-part model two chips for PLA', () => {
    const { stage } = renderStage({ model: twoPart, slots: ['pla-hijau', 'pla-putih'] });

    expect(within(stage).getByRole('button', { name: 'Slot 1: Hijau' })).toBeTruthy();
    expect(within(stage).getByRole('button', { name: 'Slot 2: Putih' })).toBeTruthy();
    expect(within(stage).queryByText(/dicetak satu warna/)).toBeNull();
  });

  it('prints a multi-part model in one colour for ABS and says so', () => {
    const { stage } = renderStage({ model: twoPart, material: 'abs', slots: ['abs-putih', 'abs-hitam'] });

    expect(within(stage).getAllByRole('button', { name: /^Slot/ })).toHaveLength(1);
    expect(within(stage).getByText(/ABS dicetak satu warna/)).toBeTruthy();
  });

  it('prints a single-colour material in the dominant slot’s colour and names that slot', () => {
    const triangles = (n: number) =>
      new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(n * 9), 3));
    const lopsided: LoadedModel = {
      ...twoPart,
      parts: [
        { geometry: triangles(2), slot: 0 },
        { geometry: triangles(30), slot: 1 },
      ],
    };
    const { stage } = renderStage({ model: lopsided, material: 'abs', slots: ['abs-hitam', 'abs-putih'] });

    expect(within(stage).getByRole('button', { name: 'Slot 2: Putih' })).toBeTruthy();
    expect(within(stage).getByText(/ABS dicetak satu warna.*slot 2/)).toBeTruthy();
  });

  it('notes when painted colours had to be simplified to one per triangle', () => {
    const { stage } = renderStage({ model: { ...model, paintSimplified: true } });

    expect(within(stage).getByText(/disederhanakan/)).toBeTruthy();
  });

  it('shows no painting note for a model whose painting is drawn in full', () => {
    const { stage } = renderStage({ model: { ...model, slotCount: 2, paintSimplified: false } });

    expect(within(stage).queryByText(/dicat|disederhanakan/)).toBeNull();
  });

  it('explains a model that needs more than four colours', () => {
    renderStage({ error: { code: 'too-many-colors', name: 'pelangi.3mf' } });

    expect(screen.getByRole('alert').textContent).toContain('pelangi.3mf');
    expect(screen.getByRole('alert').textContent).toContain('4');
  });

  it('offers a multi-colour sample file', async () => {
    const user = userEvent.setup();
    const { stage, onTryMulticolor } = renderStage();

    await user.click(within(stage).getByRole('button', { name: 'Coba file contoh multi-warna' }));

    expect(onTryMulticolor).toHaveBeenCalledTimes(1);
  });
});
