import type { CatalogSearchDocument } from '@taktils/search';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import id from '../../../messages/id.json';
import { LibraryCard } from './library-card.tsx';

const ITEM = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Stand HP Meja P1S',
  titleEn: null,
  slug: 'stand-hp-meja-p1s',
  categoryNames: ['Gadget & Elektronik'],
  recommendedMaterials: ['PLA'],
  minPriceIdr: 25_000,
  minPrintTimeSec: 3900,
  sizeClass: 'S',
  thumbnailKey: null,
} as unknown as CatalogSearchDocument;

describe('LibraryCard', () => {
  it('keeps the size and provisional badges in one container so they never overlap', () => {
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryCard item={ITEM} provisional />
      </NextIntlClientProvider>,
    );
    const box = screen.getByTestId('card-badges');
    expect(box.textContent).toContain('S');
    expect(box.textContent).toContain(id.library.provisionalBadge);
    expect(box.className).toContain('flex-wrap');
  });

  it('marks a rendered lead image with a Render badge next to the size badge', () => {
    const rendered = { ...ITEM, thumbnailKey: `catalog/renders/${ITEM.id}/1.png` };
    const { unmount } = render(
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryCard item={rendered} />
      </NextIntlClientProvider>,
    );
    const badge = screen.getByText(id.library.gallery.renderBadge);
    expect(badge.closest('[data-testid="card-badges"]')).toBeTruthy();
    expect(badge.getAttribute('data-squircle')).toBe('8');
    expect(badge.className).toContain('sq-badge');
    unmount();

    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryCard item={{ ...ITEM, thumbnailKey: 'catalog/photos/stand.png' }} />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByText(id.library.gallery.renderBadge)).toBeNull();
  });

  it('renders the title as h2 by default and h3 when asked', () => {
    const wrap = (level?: 2 | 3) => (
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryCard item={ITEM} {...(level ? { headingLevel: level } : {})} />
      </NextIntlClientProvider>
    );
    const first = render(wrap());
    expect(screen.getByRole('heading', { level: 2 })).toBeTruthy();
    first.unmount();
    render(wrap(3));
    expect(screen.getByRole('heading', { level: 3 })).toBeTruthy();
  });
});
