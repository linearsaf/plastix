import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import type { ProductFilamentOption } from '../../lib/server/library.ts';
import { CatalogStage } from './catalog-stage.tsx';

const loader = vi.hoisted(() => ({ loadCatalogPreview: vi.fn() }));
vi.mock('@/lib/load-catalog-preview.ts', () => loader);

const scene = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));
vi.mock('../stage/plate-scene.tsx', () => ({
  PlateScene: (props: Record<string, unknown>) => {
    scene.props.push(props);
    return <div data-testid="plate-scene" />;
  },
}));

const MODEL = {
  name: 'preview.glb',
  sizeMm: [70, 80, 40] as [number, number, number],
  parts: [],
  geometry: { dispose: vi.fn() },
};

const GREEN: ProductFilamentOption = {
  id: 'g',
  slug: 'pla-hijau',
  colorName: 'Hijau',
  colorHex: '#2f855a',
  finish: 'matte',
  translucent: false,
  pricePerKgIdr: 180_000,
};
const RED: ProductFilamentOption = {
  ...GREEN,
  id: 'r',
  slug: 'pla-merah',
  colorName: 'Merah',
  colorHex: '#e11d48',
};

type Props = Partial<Parameters<typeof CatalogStage>[0]>;

function stage(props: Props = {}) {
  return (
    <NextIntlClientProvider locale="id" messages={id}>
      <CatalogStage
        previewUrl="/api/catalog/media/x.glb"
        label="Kotak"
        materialCode="PLA"
        filaments={[GREEN]}
        active={false}
        onActiveChange={() => {}}
        sizeMm={[70, 80, 40]}
        {...props}
      />
    </NextIntlClientProvider>
  );
}

const lastScene = () => scene.props[scene.props.length - 1] as Record<string, unknown>;

describe('CatalogStage', () => {
  beforeEach(() => {
    scene.props = [];
    loader.loadCatalogPreview.mockReset();
    loader.loadCatalogPreview.mockResolvedValue(MODEL);
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows determinate progress in a fixed 4:3 busy container while loading', async () => {
    let report: (fraction: number) => void = () => {};
    loader.loadCatalogPreview.mockImplementation(
      (_url: string, options: { onProgress: (f: number) => void }) => {
        report = options.onProgress;
        return new Promise(() => {});
      },
    );
    const { container } = render(stage());
    act(() => report(0.4));
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('40');
    const root = container.querySelector('.sq-stage');
    expect(root?.className).toContain('aspect-[4/3]');
    expect(root?.getAttribute('aria-busy')).toBe('true');
  });

  it('keeps the page in charge of touch until the visitor asks to rotate', async () => {
    const onActiveChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(stage({ onActiveChange }));
    await screen.findByTestId('plate-scene');
    expect(lastScene().interactive).toBe(false);

    const rotate = screen.getByRole('button', { name: 'Putar 3D' });
    // The label swaps between the two actions, so the button is not also a toggle.
    expect(rotate.hasAttribute('aria-pressed')).toBe(false);
    await user.click(rotate);
    expect(onActiveChange).toHaveBeenCalledWith(true);

    rerender(stage({ onActiveChange, active: true }));
    expect(lastScene().interactive).toBe(true);
    expect(lastScene().turnLimitRad).toBe(Number.POSITIVE_INFINITY);
    const done = screen.getByRole('button', { name: 'Selesai' });
    expect(done.hasAttribute('aria-pressed')).toBe(false);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onActiveChange).toHaveBeenLastCalledWith(false);
  });

  it('does not reload the model when the colour changes', async () => {
    const { rerender } = render(stage());
    await screen.findByTestId('plate-scene');
    rerender(stage({ filaments: [RED] }));
    await waitFor(() => expect(lastScene().filament).toMatchObject({ hex: '#e11d48' }));
    expect(loader.loadCatalogPreview).toHaveBeenCalledTimes(1);
  });

  it('falls back to the schematic plate when the preview fails to load', async () => {
    loader.loadCatalogPreview.mockRejectedValue(new Error('boom'));
    const { container } = render(stage());
    expect(await screen.findByText('Pratinjau 3D belum tersedia')).toBeTruthy();
    expect(container.querySelector('svg')).toBeTruthy();
    expect(screen.queryByTestId('plate-scene')).toBeNull();
    expect(container.textContent?.toLowerCase()).not.toContain('worker');
  });

  it('falls back when the scene reports a failure', async () => {
    render(stage());
    await screen.findByTestId('plate-scene');
    act(() => (lastScene().onFail as () => void)());
    expect(await screen.findByText('Pratinjau 3D belum tersedia')).toBeTruthy();
    expect(screen.queryByTestId('plate-scene')).toBeNull();
  });

  it('releases the touch lock and leaves rotate mode when the scene fails while rotating', async () => {
    const onActiveChange = vi.fn();
    const { container } = render(stage({ onActiveChange, active: true }));
    await screen.findByTestId('plate-scene');
    expect(container.querySelector('.sq-stage')?.className).toContain('touch-none');
    act(() => (lastScene().onFail as () => void)());
    await screen.findByText('Pratinjau 3D belum tersedia');
    expect(container.querySelector('.sq-stage')?.className).not.toContain('touch-none');
    expect(onActiveChange).toHaveBeenCalledWith(false);
  });

  it('lets touches pass through the passive scene wrapper', async () => {
    const { getByTestId } = render(stage());
    await screen.findByTestId('plate-scene');
    expect(getByTestId('plate-scene').parentElement?.className).toContain('pointer-events-none');
  });

  it('is a squircle stage that follows the light/dark switch', async () => {
    const user = userEvent.setup();
    const { container } = render(stage());
    await screen.findByTestId('plate-scene');
    const root = container.querySelector('.sq-stage');
    expect(root?.getAttribute('data-squircle')).toBe('32');
    expect(root?.className).toContain('stage-light');
    await user.click(screen.getByRole('button', { name: 'Dark' }));
    expect(root?.className).toContain('stage-dark');
    expect(lastScene().stageMode).toBe('dark');
  });

  it('gives the rotate button a glacier focus ring on the dark stage and an ink ring on the light one', async () => {
    const user = userEvent.setup();
    render(stage());
    const rotate = await screen.findByRole('button', { name: 'Putar 3D' });
    expect(rotate.className).toContain('focus-visible:outline-ink');
    await user.click(screen.getByRole('button', { name: 'Dark' }));
    expect(rotate.className).toContain('focus-visible:outline-glacier');
    expect(rotate.className).not.toContain('focus-visible:outline-ink');
  });
});
