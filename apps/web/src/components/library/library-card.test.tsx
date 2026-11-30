import type { CatalogSearchDocument } from '@plastix/search';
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
