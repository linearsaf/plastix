import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import { ProductGallery, type ProductGalleryProps } from './product-gallery.tsx';

vi.mock('./catalog-stage.tsx', () => ({
  CatalogStage: (props: { active: boolean; onActiveChange: (active: boolean) => void }) => (
    <button
      type="button"
      data-testid="stage"
      data-active={String(props.active)}
      onClick={() => props.onActiveChange(true)}
    >
      stage
    </button>
  ),
}));

type Callback = (entries: Array<Partial<IntersectionObserverEntry>>) => void;
const observers: { callback: Callback; targets: Element[] }[] = [];

class FakeIntersectionObserver {
  readonly entry: { callback: Callback; targets: Element[] };
  constructor(callback: Callback) {
    this.entry = { callback, targets: [] };
    observers.push(this.entry);
  }
  observe(target: Element) {
    this.entry.targets.push(target);
  }
  unobserve() {}
  disconnect() {}
}

function report(slideIndex: number, ratio: number) {
  const observer = observers.at(-1);
  const target = observer?.targets[slideIndex];
  if (!observer || !target) throw new Error('no observer target');
  act(() => observer.callback([{ target, intersectionRatio: ratio, isIntersecting: ratio > 0 }]));
}

const scrollTo = vi.fn();

function gallery(props: Partial<ProductGalleryProps> = {}) {
  return (
    <NextIntlClientProvider locale="id" messages={id}>
      <ProductGallery
        title="Kotak"
        photos={['catalog/photos/a.png', 'catalog/renders/b.png']}
        previewUrl="/api/catalog/media?key=x.glb"
        materialCode="PLA"
        filaments={[]}
        sizeMm={[10, 10, 10]}
        {...props}
      />
    </NextIntlClientProvider>
  );
}

describe('ProductGallery', () => {
  beforeEach(() => {
    observers.length = 0;
    scrollTo.mockClear();
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is a labelled carousel of numbered slides on a snap track', () => {
    render(gallery());
    const region = screen.getByRole('region', { name: 'Galeri produk' });
    expect(region.getAttribute('aria-roledescription')).toBe('carousel');
    const slides = screen.getAllByRole('group');
    expect(slides.map((s) => s.getAttribute('aria-label'))).toEqual([
      'Slide 1 dari 3',
      'Slide 2 dari 3',
      'Slide 3 dari 3',
    ]);
    expect(slides[0]?.getAttribute('aria-roledescription')).toBe('slide');
    const track = slides[0]?.parentElement as HTMLElement;
    expect(track.className).toContain('snap-x');
    expect(track.className).toContain('snap-mandatory');
    expect(track.className).toContain('overflow-x-auto');
  });

  it('has 44 px previous/next buttons and disables previous on the first slide', () => {
    render(gallery());
    const prev = screen.getByRole('button', { name: 'Slide sebelumnya' });
    const next = screen.getByRole('button', { name: 'Slide berikutnya' });
    expect(prev.hasAttribute('disabled')).toBe(true);
    expect(next.hasAttribute('disabled')).toBe(false);
    expect(prev.className).toContain('size-11');
    expect(next.className).toContain('size-11');
  });

  it('marks the active dot and scrolls the track when one is clicked', async () => {
    const user = userEvent.setup();
    render(gallery());
    const dot1 = screen.getByRole('button', { name: 'Slide 1 dari 3' });
    const dot2 = screen.getByRole('button', { name: 'Slide 2 dari 3' });
    expect(dot1.getAttribute('aria-current')).toBe('true');
    expect(dot2.getAttribute('aria-current')).toBeNull();
    await user.click(dot2);
    expect(scrollTo).toHaveBeenCalledOnce();
    expect(scrollTo.mock.contexts[0]).toBe(screen.getAllByRole('group')[0]?.parentElement);
    expect(dot2.getAttribute('aria-current')).toBe('true');
  });

  it('moves with the arrow keys from inside the gallery', () => {
    render(gallery());
    const dot1 = screen.getByRole('button', { name: 'Slide 1 dari 3' });
    dot1.focus();
    fireEvent.keyDown(dot1, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: 'Slide 2 dari 3' }).getAttribute('aria-current')).toBe('true');
    fireEvent.keyDown(dot1, { key: 'ArrowLeft' });
    expect(dot1.getAttribute('aria-current')).toBe('true');
  });

  it('mounts the 3D stage only after the viewer slide is a quarter in view', async () => {
    render(gallery());
    expect(screen.queryByTestId('stage')).toBeNull();
    report(1, 0.1);
    expect(screen.queryByTestId('stage')).toBeNull();
    report(1, 0.3);
    expect(await screen.findByTestId('stage')).toBeTruthy();
  });

  it('clips the track while rotating and lets go of the stage before paging', async () => {
    const user = userEvent.setup();
    render(gallery());
    report(1, 0.6);
    await user.click(await screen.findByTestId('stage'));
    const track = screen.getAllByRole('group')[0]?.parentElement as HTMLElement;
    expect(screen.getByTestId('stage').getAttribute('data-active')).toBe('true');
    expect(track.className).toContain('overflow-x-hidden');
    expect(track.className).not.toContain('overflow-x-auto');

    await user.click(screen.getByRole('button', { name: 'Slide berikutnya' }));
    expect(screen.getByTestId('stage').getAttribute('data-active')).toBe('false');
    expect(track.className).toContain('overflow-x-auto');
  });

  it('leaving the 3D slide ends rotate mode', async () => {
    const user = userEvent.setup();
    render(gallery());
    report(1, 0.6);
    await user.click(await screen.findByTestId('stage'));
    report(2, 0.9);
    expect(screen.getByTestId('stage').getAttribute('data-active')).toBe('false');
  });

  it('badges renders and prioritises only the first photo', () => {
    render(gallery());
    expect(screen.getByText('Render')).toBeTruthy();
    const imgs = screen.getAllByRole('img');
    const first = imgs.find((img) => img.getAttribute('alt') === 'Kotak, foto 1');
    // The 3D slide between them is not a photo, so the second photo is "foto 2".
    const second = imgs.find((img) => img.getAttribute('alt') === 'Kotak, foto 2');
    expect(first?.getAttribute('fetchpriority')).toBe('high');
    expect(first?.getAttribute('sizes')).toBeTruthy();
    expect(second?.getAttribute('loading')).toBe('lazy');
    expect(imgs.some((img) => img.getAttribute('alt') === 'Kotak, foto 3')).toBe(false);
  });

  it('draws the track focus ring inside the clipped frame', () => {
    render(gallery());
    const track = screen.getAllByRole('group')[0]?.parentElement as HTMLElement;
    const frame = track.parentElement as HTMLElement;
    // The frame clips anything outside it, so the ring is an overlay drawn by the frame itself.
    expect(frame.className).toContain('focus-frame');
    expect(frame.className).toContain('relative');
    expect(track.className).toContain('focus-visible:outline-none');
    expect(track.className).toContain('focus-visible:shadow-none');
  });

  it('renders a placeholder without controls when there is nothing to page', () => {
    render(gallery({ photos: [], previewUrl: null }));
    expect(screen.getByText(/Belum ada foto cetak nyata/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Slide berikutnya' })).toBeNull();
  });
});
