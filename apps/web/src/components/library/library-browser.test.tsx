import type { CatalogSearchDocument } from '@plastix/search';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import { LibraryBrowser } from './library-browser.tsx';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/library',
}));

const ITEM_1: CatalogSearchDocument = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Stand HP Meja P1S',
  titleEn: 'Desk Phone Stand P1S',
  slug: 'stand-hp-meja-p1s',
  description: 'Stand HP minimalis.',
  descriptionEn: null,
  primaryCategorySlug: 'gadget-elektronik',
  secondaryCategorySlug: null,
  categorySlugs: ['gadget-elektronik'],
  categoryNames: ['Gadget & Elektronik'],
  tags: ['stand'],
  recommendedMaterials: ['PLA', 'PETG'],
  minPriceIdr: 25_000,
  minPrintTimeSec: 3900,
  sizeClass: 'S',
  isScalable: false,
  needsSupport: false,
  assemblyType: 'SINGLE_PART',
  purpose: 'FUNCTIONAL',
  designSource: 'SAF_OWNED',
  licenseType: 'SAF_OWNED',
  activeNozzles: [0.4],
  thumbnailKey: null,
  popularityScore: 10,
  createdAtTs: 1_700_000_000,
};

const ITEM_2: CatalogSearchDocument = {
  ...ITEM_1,
  id: '00000000-0000-4000-8000-000000000002',
  title: 'Kotak Penyimpanan Modular',
  titleEn: 'Modular Storage Box',
  slug: 'kotak-penyimpanan-modular',
  primaryCategorySlug: 'organizer-penyimpanan',
  categorySlugs: ['organizer-penyimpanan'],
  categoryNames: ['Organizer & Penyimpanan'],
  recommendedMaterials: ['PLA'],
  minPriceIdr: 42_000,
};

const CATEGORIES = [
  {
    id: 'c1',
    name: 'Gadget & Elektronik',
    nameEn: 'Gadget & Electronics',
    slug: 'gadget-elektronik',
    parentId: null,
    children: [],
  },
  {
    id: 'c2',
    name: 'Organizer & Penyimpanan',
    nameEn: 'Organizers & Storage',
    slug: 'organizer-penyimpanan',
    parentId: null,
    children: [],
  },
];

describe('LibraryBrowser', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders SSR items, fetches on filter/load-more, and shows upload CTA when empty', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [ITEM_2],
            total: 2,
            page: 2,
            limit: 1,
            hasMore: false,
            facets: {},
            provisional: true,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [],
            total: 0,
            page: 1,
            limit: 1,
            hasMore: false,
            facets: {},
            provisional: true,
          }),
          { status: 200 },
        ),
      );

    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryBrowser
          categories={CATEGORIES}
          initialQuery={{ urut: 'populer', halaman: 1, batas: 1 }}
          initialResult={{
            items: [ITEM_1],
            total: 2,
            page: 1,
            limit: 1,
            hasMore: true,
            facets: { categorySlugs: { 'gadget-elektronik': 1 } },
            provisional: true,
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByText('Stand HP Meja P1S')).toBeTruthy();
    expect(screen.getByText('Mulai Rp 25.000')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Muat lebih banyak' }));
    await waitFor(() => expect(screen.getByText('Kotak Penyimpanan Modular')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith('/api/library?halaman=2&batas=1');

    const searchInput = screen.getByRole('searchbox');
    await user.type(searchInput, 'tidakada');
    await user.click(screen.getByRole('button', { name: 'Cari' }));

    await waitFor(() => expect(screen.getByText('Belum ada model yang cocok')).toBeTruthy());
    const uploadLink = screen.getByRole('link', { name: 'Unggah file model' });
    expect(uploadLink.getAttribute('href')).toBe('/unggah');
  });
});
