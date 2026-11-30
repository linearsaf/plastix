import type { CatalogSearchDocument } from '@taktils/search';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import { cumulativeQuery } from '../../lib/library-query.ts';
import { LibraryBrowser } from './library-browser.tsx';

/** Fired after a pushState, standing in for the Next router noticing a patched pushState. */
const NAVIGATE_EVENT = 'test:navigate';

// Like the Next router: search params follow pushState and popstate (and a Link navigation).
vi.mock('next/navigation', async (importOriginal) => {
  const { useMemo, useSyncExternalStore } = await import('react');
  const subscribe = (onChange: () => void) => {
    window.addEventListener('popstate', onChange);
    // A literal: the mock factory is hoisted above NAVIGATE_EVENT.
    window.addEventListener('test:navigate', onChange);
    return () => {
      window.removeEventListener('popstate', onChange);
      window.removeEventListener('test:navigate', onChange);
    };
  };
  return {
    ...(await importOriginal<typeof import('next/navigation')>()),
    usePathname: () => '/library',
    useSearchParams: () => {
      const search = useSyncExternalStore(
        subscribe,
        () => window.location.search,
        () => '',
      );
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
});

const originalPushState = window.history.pushState.bind(window.history);

/** A Link navigation: the URL and the router's search params change without a popstate. */
function navigateTo(url: string) {
  originalPushState(null, '', url);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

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
  beforeEach(() => {
    // The URL matches the default initialQuery, as after a real server render.
    window.history.replaceState(null, '', '/library?batas=1');
    window.history.pushState = (...args: Parameters<History['pushState']>) => {
      originalPushState(...args);
      window.dispatchEvent(new Event(NAVIGATE_EVENT));
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.pushState = originalPushState;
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
    expect(uploadLink.getAttribute('href')).toBe('/id/unggah');
  });

  function renderBrowser(initialQuery = { urut: 'populer' as const, halaman: 1, batas: 1 }) {
    return render(
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryBrowser
          categories={CATEGORIES}
          initialQuery={initialQuery}
          initialResult={{
            items: [ITEM_1],
            total: 2,
            page: 1,
            limit: 1,
            hasMore: true,
            facets: {},
            provisional: true,
          }}
        />
      </NextIntlClientProvider>,
    );
  }

  function jsonResponse(items: CatalogSearchDocument[]) {
    return new Response(
      JSON.stringify({
        items,
        total: 2,
        page: 1,
        limit: 1,
        hasMore: false,
        facets: {},
        provisional: true,
      }),
      { status: 200 },
    );
  }

  it('applies a filter with pushState, not replaceState', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_1]));
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    renderBrowser();

    await user.click(screen.getAllByRole('button', { name: /Gadget & Elektronik/ })[0] as HTMLElement);

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(String(push.mock.calls[0]?.[2])).toContain('kategori=gadget-elektronik');
    expect(replace).not.toHaveBeenCalled();
  });

  it('restores the previous query on popstate', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_2]));
    renderBrowser();

    window.history.replaceState(null, '', '/library?material=PETG');
    window.dispatchEvent(new PopStateEvent('popstate'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/library?material=PETG'));
    await waitFor(() => expect(screen.getByText('Kotak Penyimpanan Modular')).toBeTruthy());
    const petg = screen.getAllByRole('button', { name: /PETG/ })[0] as HTMLElement;
    expect(petg.getAttribute('aria-pressed')).toBe('true');
    window.history.replaceState(null, '', '/');
  });

  it('reconciles on mount when Back remounts a cached render whose URL has more pages', async () => {
    window.history.replaceState(null, '', '/library?halaman=2&batas=1');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_1, ITEM_2]));
    renderBrowser();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/library?batas=2'));
    await waitFor(() => expect(screen.getByText('Kotak Penyimpanan Modular')).toBeTruthy());
    window.history.replaceState(null, '', '/');
  });

  it('does not fetch on mount when the URL matches the server-rendered query', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_2]));
    renderBrowser();
    // Let any mount effect run before asserting nothing was requested.
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Stand HP Meja P1S')).toBeTruthy();
  });

  it('fetches once for its own filter push, not again when the router echoes the URL', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_1]));
    renderBrowser();

    await user.click(screen.getAllByRole('button', { name: /PETG/ })[0] as HTMLElement);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/library?material=PETG&batas=1'));
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    window.history.replaceState(null, '', '/');
  });

  it('resets to the bare library when a link navigates to /library while it stays mounted', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_1]));
    renderBrowser();

    await user.click(screen.getAllByRole('button', { name: /PETG/ })[0] as HTMLElement);
    const petg = () => screen.getAllByRole('button', { name: /PETG/ })[0] as HTMLElement;
    await waitFor(() => expect(petg().getAttribute('aria-pressed')).toBe('true'));

    navigateTo('/library');

    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith('/api/library'));
    await waitFor(() => expect(petg().getAttribute('aria-pressed')).toBe('false'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    window.history.replaceState(null, '', '/');
  });

  it('load more keeps earlier items', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_2]));
    renderBrowser();

    await user.click(screen.getByRole('button', { name: 'Muat lebih banyak' }));

    await waitFor(() => expect(screen.getByText('Kotak Penyimpanan Modular')).toBeTruthy());
    expect(screen.getByText('Stand HP Meja P1S')).toBeTruthy();
  });

  it('search input is 16px, a searchbox, enterkeyhint=search and keeps the focus ring', () => {
    renderBrowser();
    const input = screen.getByRole('searchbox');
    expect(input.getAttribute('type')).toBe('search');
    expect(input.getAttribute('enterkeyhint')).toBe('search');
    expect(input.className).toContain('text-base');
    expect(input.className).not.toContain('focus:outline-none');
    expect(input.className).toContain('placeholder:text-ink-soft');
    expect(input.getAttribute('placeholder')).toBe('Cari model…');
  });

  it('sort is a radiogroup labelled Urutkan with 44px options', () => {
    renderBrowser();
    const group = screen.getByRole('radiogroup', { name: 'Urutkan' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.length).toBe(4);
    for (const radio of radios) expect(radio.className).toContain('min-h-11');
    expect(within(group).getByRole('radio', { name: 'Populer' }).getAttribute('aria-checked')).toBe('true');
  });

  it('keeps old cards, marks the grid busy and announces the count while loading', async () => {
    const user = userEvent.setup();
    let resolve: (r: Response) => void = () => {};
    vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>((r) => (resolve = r)));
    renderBrowser();

    await user.click(screen.getByRole('radio', { name: 'Terbaru' }));

    const grid = screen.getByTestId('library-grid');
    expect(screen.getByText('Stand HP Meja P1S')).toBeTruthy();
    expect(grid.getAttribute('aria-busy')).toBe('true');
    expect(grid.className).toContain('opacity-60');
    expect(screen.getByText('2 model ditemukan').closest('[aria-live="polite"]')).toBeTruthy();

    resolve(jsonResponse([ITEM_2]));
    await waitFor(() => expect(grid.getAttribute('aria-busy')).toBe('false'));
    expect(screen.getByText('Kotak Penyimpanan Modular')).toBeTruthy();
  });

  it('shows 6 skeleton cards when the list is empty and loading', async () => {
    const user = userEvent.setup();
    const emptyResult = {
      items: [],
      total: 0,
      page: 1,
      limit: 1,
      hasMore: false,
      facets: {},
      provisional: true,
    };
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(emptyResult), { status: 200 }))
      .mockReturnValueOnce(new Promise<Response>(() => {}));
    renderBrowser();
    await user.type(screen.getByRole('searchbox'), 'zzz');
    await user.click(screen.getByRole('button', { name: /^Cari$/ }));
    await screen.findByText('Belum ada model yang cocok');
    await user.click(screen.getByRole('radio', { name: 'Terbaru' }));
    expect(await screen.findAllByTestId('library-skeleton')).toHaveLength(6);
    expect(screen.getByText('Memuat model…')).toBeTruthy();
  });

  it('keeps previous items and offers retry when the fetch rejects', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(jsonResponse([ITEM_2]));
    renderBrowser();

    window.history.replaceState(null, '', '/library?material=PETG');
    window.dispatchEvent(new PopStateEvent('popstate'));

    const retry = await screen.findByRole('button', { name: 'Coba lagi' });
    expect(screen.getByText('Gagal memuat model.')).toBeTruthy();
    expect(screen.getByText('Stand HP Meja P1S')).toBeTruthy();
    expect(retry.className).toContain('min-h-11');
    expect(screen.getByTestId('library-grid').getAttribute('aria-busy')).toBe('false');

    await user.click(retry);
    await waitFor(() => expect(screen.getByText('Kotak Penyimpanan Modular')).toBeTruthy());
    expect(screen.queryByText('Gagal memuat model.')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    window.history.replaceState(null, '', '/');
  });

  it('popstate to ?halaman=2&batas=N requests the cumulative set', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_2]));
    renderBrowser();

    window.history.replaceState(null, '', '/library?halaman=2&batas=12');
    window.dispatchEvent(new PopStateEvent('popstate'));

    const expected = cumulativeQuery({ urut: 'populer', halaman: 2, batas: 12 });
    expect(expected).toMatchObject({ halaman: 1, batas: 24 });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/library?batas=24'));
    window.history.replaceState(null, '', '/');
  });

  it('lays the grid out in two columns on phones with eager first images and a press cue', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_1]));
    const withThumb = (item: CatalogSearchDocument, n: number) => ({
      ...item,
      id: `00000000-0000-4000-8000-00000000010${n}`,
      slug: `item-${n}`,
      thumbnailKey: `thumbs/${n}.webp`,
    });
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryBrowser
          categories={CATEGORIES}
          initialQuery={{ urut: 'populer', halaman: 1, batas: 4 }}
          initialResult={{
            items: [1, 2, 3, 4].map((n) => withThumb(ITEM_1, n)),
            total: 4,
            page: 1,
            limit: 4,
            hasMore: false,
            facets: {},
            provisional: false,
          }}
        />
      </NextIntlClientProvider>,
    );
    const grid = screen.getByTestId('library-grid');
    expect(grid.className).toContain('grid-cols-2');
    expect(grid.className).not.toContain('grid-cols-1');
    const imgs = within(grid).getAllByRole('img');
    expect(imgs.map((img) => img.getAttribute('loading'))).toEqual(['eager', 'eager', 'lazy', 'lazy']);
    expect(within(grid).getAllByRole('link')[0]?.className).toContain('active:scale-[0.98]');
  });

  it('switches category from the rail through the same pushState path', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([ITEM_1]));
    const push = vi.spyOn(window.history, 'pushState');
    renderBrowser();
    const rail = screen.getByTestId('category-rail');
    await user.click(within(rail).getByRole('button', { name: 'Organizer & Penyimpanan' }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(String(push.mock.calls[0]?.[2])).toContain('kategori=organizer-penyimpanan');
  });
});
