import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import type { CatalogProductDetail } from '../../lib/server/library.ts';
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

describe('ProductDetail', () => {
  afterEach(() => {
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
    expect(cartLink.getAttribute('href')).toBe('/keranjang');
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
});
