import type { CatalogSearchDocument } from '@taktils/search';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { formatIdr } from '@/lib/library-format.ts';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { FeaturedLibrary } from './featured-library.tsx';

vi.mock('@/i18n/navigation.ts', () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string | { pathname: string; params?: Record<string, string> };
    children: React.ReactNode;
  }) => (
    <a href={typeof href === 'string' ? href : (href.params?.slug ?? href.pathname)} {...rest}>
      {children}
    </a>
  ),
}));

function doc(n: number): CatalogSearchDocument {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    title: `Model ${n}`,
    titleEn: null,
    slug: `model-${n}`,
    categoryNames: ['Gadget'],
    recommendedMaterials: ['PLA'],
    minPriceIdr: 25_000 + n * 1000,
    minPrintTimeSec: 3900,
    sizeClass: 'S',
    thumbnailKey: null,
  } as unknown as CatalogSearchDocument;
}

function renderFeatured(
  items: readonly CatalogSearchDocument[],
  locale: 'id' | 'en' = 'id',
  provisional = false,
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      <FeaturedLibrary items={items} provisional={provisional} />
    </NextIntlClientProvider>,
  );
}

describe('FeaturedLibrary', () => {
  it('renders nothing at all when there are no items', () => {
    const { container } = renderFeatured([]);
    expect(container.innerHTML).toBe('');
  });

  it('is a labelled section with a heading, a lede and a card per item', () => {
    renderFeatured([doc(1), doc(2), doc(3)]);
    const section = screen.getByRole('region', { name: 'Model siap cetak' });
    expect(within(section).getByText('Harga dari slicing nyata, tinggal pilih warna.')).toBeTruthy();
    expect(within(section).getAllByRole('link', { name: /Model \d/ })).toHaveLength(3);
  });

  it('lazy-loads every card image: the rail sits below the fold', () => {
    const withThumb = (n: number) => ({ ...doc(n), thumbnailKey: `catalog/photos/${n}.png` });
    renderFeatured([withThumb(1), withThumb(2), withThumb(3)]);
    const imgs = screen.getAllByRole('img');
    expect(imgs).toHaveLength(3);
    expect(imgs.map((img) => img.getAttribute('loading'))).toEqual(['lazy', 'lazy', 'lazy']);
  });

  it('shows the real minimum price on each card', () => {
    renderFeatured([doc(1)]);
    const expected = id.library.fromPrice.replace('{price}', formatIdr(26_000));
    expect(screen.getByText(expected)).toBeTruthy();
  });

  it('links "Lihat semua" to /library with a 44 px target', () => {
    renderFeatured([doc(1)]);
    const all = screen.getByRole('link', { name: 'Lihat semua' });
    expect(all.getAttribute('href')).toBe('/library');
    expect(all.className).toContain('min-h-11');
  });

  it('lays out as a bleeding snap rail on phones and a grid from sm', () => {
    renderFeatured([doc(1), doc(2)]);
    const list = screen.getByRole('list');
    expect(list.className).toContain('snap-x');
    expect(list.className).toContain('-mx-4');
    expect(list.className).toContain('sm:grid');
    expect(list.className).toContain('lg:grid-cols-3');
    expect(list.className).toContain('xl:grid-cols-4');
  });

  it('is translated in English', () => {
    renderFeatured([doc(1)], 'en');
    expect(screen.getByRole('region', { name: 'Ready-to-print models' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See all' })).toBeTruthy();
  });

  it('shows the provisional badge on every card only when prices are provisional', () => {
    const on = renderFeatured([doc(1), doc(2)], 'id', true);
    expect(screen.getAllByText(id.library.provisionalBadge)).toHaveLength(2);
    on.unmount();
    renderFeatured([doc(1), doc(2)], 'id', false);
    expect(screen.queryByText(id.library.provisionalBadge)).toBeNull();
  });

  it('keeps a clean outline: section h2, card titles h3', () => {
    renderFeatured([doc(1), doc(2)]);
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2);
  });
});
