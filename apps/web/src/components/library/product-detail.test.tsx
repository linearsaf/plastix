import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import type { CatalogProductDetail } from '../../lib/server/library.ts';
import { ProductConfigurator, type ProductSelection } from './product-configurator.tsx';
import { ProductDetail } from './product-detail.tsx';

const authMock = vi.hoisted(() => ({ ensureAnonymousSession: vi.fn(async () => undefined) }));
vi.mock('@/lib/auth/client.ts', () => authMock);

const PRODUCT: CatalogProductDetail = {
  id: '00000000-0000-4000-8000-000000000010',
  slug: 'kotak-organizer-ccby',
  title: 'Kotak Organizer Modular',
  titleEn: 'Modular Organizer Box',
  description: 'Kotak serbaguna untuk meja kerja.',
  descriptionEn: null,
  photos: ['catalog/test/kotak.png'],
  previewStorageKey: null,
  dimensionsMm: [90, 90, 45],
  sizeClass: 'M',
  isScalable: false,
  minScalePct: 100,
  maxScalePct: 100,
  needsSupport: false,
  assemblyType: 'MULTI_PART',
  purpose: 'FUNCTIONAL',
  designSource: 'COMMUNITY',
  licenseType: 'CC_BY',
  attribution: {
    creator: 'Raka Maker',
    title: 'Modular Box V2',
    license: 'CC BY 4.0',
    sourceUrl: 'https://example.com/modular-box',
    modified: true,
  },
  categories: [
    { name: 'Organizer & Penyimpanan', nameEn: 'Organizers & Storage', slug: 'organizer-penyimpanan' },
  ],
  tags: ['kotak', 'meja'],
  estimatedShipDate: '2026-12-03',
  provisional: true,
  pricingParams: {
    wasteFactor: 0.05,
    machineRatePerHour: 12_000,
    postProcessPerUnit: 2_000,
    setupPerLine: 3_000,
    paymentFeeReservePct: 0.02,
    minLinePrice: 15_000,
    roundingStepIdr: 500,
  },
  combinations: [
    {
      materialCode: 'PLA',
      materialName: 'PLA',
      supportsMultiColor: true,
      presetCode: 'detail',
      presetName: 'Detail',
      layerHeightMm: 0.12,
      infillPercent: 15,
      weightG: 32,
      slotCount: 1,
      slotWeightsG: [32],
      printTimeSeconds: 7200,
      cheapestPriceIdr: 38_500,
      timeCorrectionFactor: 1,
      filaments: [
        {
          id: '00000000-0000-4000-8000-000000000101',
          slug: 'pla-hijau',
          colorName: 'Hijau',
          colorHex: '#2f855a',
          finish: 'matte',
          translucent: false,
          pricePerKgIdr: 180_000,
        },
      ],
    },
    {
      materialCode: 'PLA',
      materialName: 'PLA',
      supportsMultiColor: true,
      presetCode: 'standar',
      presetName: 'Standar',
      layerHeightMm: 0.2,
      infillPercent: 15,
      weightG: 30,
      slotCount: 1,
      slotWeightsG: [30],
      printTimeSeconds: 3600,
      cheapestPriceIdr: 25_000,
      timeCorrectionFactor: 1,
      filaments: [
        {
          id: '00000000-0000-4000-8000-000000000101',
          slug: 'pla-hijau',
          colorName: 'Hijau',
          colorHex: '#2f855a',
          finish: 'matte',
          translucent: false,
          pricePerKgIdr: 180_000,
        },
        {
          id: '00000000-0000-4000-8000-000000000102',
          slug: 'pla-merah-silk',
          colorName: 'Merah Silk',
          colorHex: '#e11d48',
          finish: 'silk',
          translucent: false,
          pricePerKgIdr: 320_000,
        },
      ],
    },
  ],
};

vi.mock('./catalog-stage.tsx', () => ({
  CatalogStage: () => <div data-testid="stage" />,
}));

function renderDetail() {
  return render(
    <NextIntlClientProvider locale="id" messages={id}>
      <ProductDetail product={PRODUCT} />
    </NextIntlClientProvider>,
  );
}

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

function reportCta(target: Element, isIntersecting: boolean) {
  // The CTA's wrapper is what is observed: match any observed element that holds the button.
  const observer = observers.find((o) => o.targets.some((t) => t.contains(target)));
  if (!observer) throw new Error('the primary CTA is not observed');
  act(() => observer.callback([{ target, isIntersecting }]));
}

describe('ProductDetail', () => {
  beforeEach(() => {
    observers.length = 0;
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    authMock.ensureAnonymousSession.mockClear();
  });

  it('recalculates price immediately across presets, displays CC BY attribution & non-food-safe note, and adds to cart', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [], itemCount: 1, subtotalIdr: 38_500, provisional: true }), {
        status: 201,
      }),
    );

    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <ProductDetail product={PRODUCT} />
      </NextIntlClientProvider>,
    );

    expect(screen.getByText('Kotak Organizer Modular')).toBeTruthy();
    expect(screen.getByText('Raka Maker')).toBeTruthy();
    expect(screen.getByText('Produk cetak FDM tidak diklaim food-safe.')).toBeTruthy();

    const priceBefore = screen.getByTestId('product-price').textContent;
    await user.click(screen.getByRole('radio', { name: /Detail/i }));
    const priceAfter = screen.getByTestId('product-price').textContent;
    expect(priceAfter).not.toBe(priceBefore);

    await user.click(screen.getByRole('button', { name: 'Tambah ke keranjang' }));
    await waitFor(() => expect(screen.getByText('Ditambahkan ke keranjang.')).toBeTruthy());

    expect(authMock.ensureAnonymousSession).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith('/api/cart', expect.objectContaining({ method: 'POST' }));
    const cartLink = screen.getByRole('link', { name: 'Lihat keranjang' });
    expect(cartLink.getAttribute('href')).toBe('/id/keranjang');
    expect(cartLink.className).not.toContain('text-racing');
  });

  it('opens on the cheapest combination, not the first one', async () => {
    const user = userEvent.setup();
    renderDetail();
    // Fixture lists Detail first, Standar is cheaper.
    expect(screen.getByRole('radio', { name: /Standar/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: /Detail/ }).getAttribute('aria-checked')).toBe('false');
    const cheapest = screen.getByTestId('product-price').textContent;
    await user.click(screen.getByRole('radio', { name: /Detail/ }));
    expect(screen.getByTestId('product-price').textContent).not.toBe(cheapest);
    await user.click(screen.getByRole('radio', { name: /Standar/ }));
    expect(screen.getByTestId('product-price').textContent).toBe(cheapest);
  });

  it('renders material and preset as radiogroups with an Indonesian layer height', () => {
    renderDetail();
    expect(screen.getByRole('radiogroup', { name: 'Material' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Kualitas cetak' })).toBeTruthy();
    expect(screen.getByText('0,20 mm · 15 %')).toBeTruthy();
    expect(screen.getByText('0,12 mm · 15 %')).toBeTruthy();
  });

  it('renders filament colours as a radiogroup moved with the arrow keys', async () => {
    const user = userEvent.setup();
    renderDetail();
    const group = screen.getByRole('radiogroup', { name: /Warna filamen/ });
    expect(group).toBeTruthy();
    const first = screen.getByRole('radio', { name: 'Hijau' });
    const second = screen.getByRole('radio', { name: 'Merah Silk' });
    expect(first.getAttribute('aria-checked')).toBe('true');
    first.focus();
    await user.keyboard('{ArrowRight}');
    expect(second.getAttribute('aria-checked')).toBe('true');
  });

  it('labels the quantity controls and announces the value in an output', async () => {
    const user = userEvent.setup();
    renderDetail();
    const output = screen.getByRole('status', { name: /Jumlah/ });
    expect(output.tagName).toBe('OUTPUT');
    expect(output.getAttribute('aria-live')).toBe('polite');
    expect(output.textContent).toBe('1');
    await user.click(screen.getByRole('button', { name: 'Tambah jumlah' }));
    expect(output.textContent).toBe('2');
    await user.click(screen.getByRole('button', { name: 'Kurangi jumlah' }));
    expect(output.textContent).toBe('1');
  });

  it('shows the gallery instead of photo and preview tabs', () => {
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <ProductDetail product={PRODUCT} />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Foto' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pratinjau 3D' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Galeri produk' })).toBeTruthy();
  });

  it('shows a plain placeholder for a product with no photo and no preview', () => {
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <ProductDetail product={{ ...PRODUCT, photos: [], previewStorageKey: null }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(/Belum ada foto cetak nyata/)).toBeTruthy();
    expect(screen.queryByText(/worker/i)).toBeNull();
  });

  it('puts the category, H1 and description in the product header ahead of the configurator', () => {
    renderDetail();
    const header = document.querySelector('[data-slot="product-header"]');
    const configurator = screen.getByRole('region', { name: 'Konfigurasi cetak' });
    if (!header) throw new Error('no product header');
    expect(header.querySelector('h1')?.textContent).toBe('Kotak Organizer Modular');
    expect(header.textContent).toContain('Organizer & Penyimpanan');
    expect(header.textContent).toContain('Kotak serbaguna untuk meja kerja.');
    expect(header.compareDocumentPosition(configurator) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(header.parentElement).toBe(configurator.parentElement?.parentElement);
  });

  it('shows the sticky buy bar only while the primary CTA is out of view', () => {
    renderDetail();
    const bar = screen.getByTestId('sticky-buy-bar');
    const cta = screen.getByRole('button', { name: 'Tambah ke keranjang' });
    // Hidden at first: exactly one accessible add-to-cart button.
    expect(bar.hasAttribute('inert')).toBe(true);

    reportCta(cta, false);
    expect(bar.hasAttribute('inert')).toBe(false);
    expect(screen.getAllByRole('button', { name: 'Tambah ke keranjang' })).toHaveLength(2);

    reportCta(cta, true);
    expect(bar.hasAttribute('inert')).toBe(true);
    expect(screen.getAllByRole('button', { name: 'Tambah ke keranjang' })).toHaveLength(1);
  });

  it('hides the bar while the site footer is on screen, even with the CTA out of view', () => {
    const footer = document.createElement('footer');
    document.body.appendChild(footer);
    try {
      renderDetail();
      const bar = screen.getByTestId('sticky-buy-bar');
      const cta = screen.getByRole('button', { name: 'Tambah ke keranjang' });
      reportCta(cta, false);
      expect(bar.hasAttribute('inert')).toBe(false);

      const footerObserver = observers.find((o) => o.targets.includes(footer));
      if (!footerObserver) throw new Error('the footer is not observed');
      act(() => footerObserver.callback([{ target: footer, isIntersecting: true }]));
      expect(bar.hasAttribute('inert')).toBe(true);
      expect(bar.getAttribute('aria-hidden')).toBe('true');

      act(() => footerObserver.callback([{ target: footer, isIntersecting: false }]));
      expect(bar.hasAttribute('inert')).toBe(false);
    } finally {
      footer.remove();
    }
  });

  it('confirms an add from the bar with a cart link while the configurator keeps the only live region', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [], itemCount: 1, subtotalIdr: 25_000, provisional: true }), {
        status: 201,
      }),
    );
    renderDetail();
    const bar = screen.getByTestId('sticky-buy-bar');
    reportCta(screen.getByRole('button', { name: 'Tambah ke keranjang' }), false);
    const barButton = bar.querySelector('button');
    if (!barButton) throw new Error('no bar button');
    await user.click(barButton);
    await waitFor(() => expect(screen.getByText('Ditambahkan ke keranjang.')).toBeTruthy());
    expect(within(bar).getByRole('link', { name: 'Lihat keranjang' })).toBeTruthy();
    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(bar.querySelector('[role="status"],[role="alert"]')).toBeNull();
  });

  it('returns the bar to price and button about four seconds after the confirmation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ items: [], itemCount: 1, subtotalIdr: 25_000, provisional: true }), {
          status: 201,
        }),
      );
      renderDetail();
      const bar = screen.getByTestId('sticky-buy-bar');
      reportCta(screen.getByRole('button', { name: 'Tambah ke keranjang' }), false);
      const barButton = bar.querySelector('button');
      if (!barButton) throw new Error('no bar button');
      fireEvent.click(barButton);
      await waitFor(() => expect(within(bar).queryByRole('link', { name: 'Lihat keranjang' })).toBeTruthy());
      // Flush the passive effect that arms the 4 s timer before moving the clock.
      await act(async () => {});
      await act(async () => {
        vi.advanceTimersByTime(4100);
      });
      expect(within(bar).queryByRole('link', { name: 'Lihat keranjang' })).toBeNull();
      expect(within(bar).getByRole('button', { name: 'Tambah ke keranjang' })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a failed add in the bar while the configurator keeps the only alert', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 500 }));
    renderDetail();
    const bar = screen.getByTestId('sticky-buy-bar');
    reportCta(screen.getByRole('button', { name: 'Tambah ke keranjang' }), false);
    const barButton = bar.querySelector('button');
    if (!barButton) throw new Error('no bar button');
    await user.click(barButton);
    await waitFor(() => expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1));
    const text = within(bar).getByText('Gagal menambahkan ke keranjang. Coba lagi.');
    expect(text.getAttribute('aria-hidden')).toBe('true');
    expect(bar.querySelector('[role="alert"]')).toBeNull();
  });

  it('leads the right column with the price block on desktop, ahead of the options and the CTA', () => {
    renderDetail();
    const price = screen.getByTestId('product-price');
    expect(price.closest('[data-slot="price-block"]')?.className).toContain('lg:order-1');
    expect(document.querySelectorAll('[data-testid="product-price"]')).toHaveLength(1);
    expect(document.querySelector('[data-slot="product-header"] p')?.className).toContain('lg:line-clamp-2');
  });

  it('gives a multi-slot (AMS) product one colour group per slot and prices each slot', async () => {
    const user = userEvent.setup();
    const [, standar] = PRODUCT.combinations;
    if (!standar) throw new Error('fixture incomplete');
    const ams: CatalogProductDetail = {
      ...PRODUCT,
      combinations: [{ ...standar, slotCount: 2, weightG: 32, slotWeightsG: [20, 12] }],
    };
    const onSelectionChange = vi.fn();
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <ProductConfigurator product={ams} onSelectionChange={onSelectionChange} />
      </NextIntlClientProvider>,
    );

    const slot1 = screen.getByRole('radiogroup', { name: 'Warna slot 1 · Hijau (20 g)' });
    const slot2 = screen.getByRole('radiogroup', { name: 'Warna slot 2 · Hijau (12 g)' });
    expect(screen.getAllByRole('radiogroup', { name: /^Warna slot/ })).toHaveLength(2);
    const before = screen.getByTestId('product-price').textContent;

    await user.click(within(slot2).getByRole('radio', { name: 'Merah Silk' }));

    expect(screen.getByRole('radiogroup', { name: 'Warna slot 2 · Merah Silk (12 g)' })).toBe(slot2);
    expect(within(slot1).getByRole('radio', { name: 'Hijau' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('product-price').textContent).not.toBe(before);
    const last = onSelectionChange.mock.lastCall?.[0] as ProductSelection;
    expect(last.materialCode).toBe('PLA');
    expect(last.filaments.map((f) => f.colorName)).toEqual(['Hijau', 'Merah Silk']);
  });

  it('mirrors the configurator price in the bar and adds to cart through the same handler', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [], itemCount: 1, subtotalIdr: 25_000, provisional: true }), {
        status: 201,
      }),
    );
    renderDetail();
    const bar = screen.getByTestId('sticky-buy-bar');
    reportCta(screen.getByRole('button', { name: 'Tambah ke keranjang' }), false);
    expect(bar.textContent).toContain(screen.getByTestId('product-price').textContent ?? 'missing');

    await user.click(screen.getByRole('radio', { name: /Detail/ }));
    expect(bar.textContent).toContain(screen.getByTestId('product-price').textContent ?? 'missing');

    const barButton = bar.querySelector('button');
    if (!barButton) throw new Error('no bar button');
    await user.click(barButton);
    await waitFor(() => expect(screen.getByText('Ditambahkan ke keranjang.')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith('/api/cart', expect.objectContaining({ method: 'POST' }));
  });
});
