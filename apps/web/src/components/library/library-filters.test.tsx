import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import type { LibraryQuery } from '../../lib/library-query.ts';
import type { CategoryNode } from '../../lib/server/library.ts';
import { LibraryFilters } from './library-filters.tsx';

function node(slug: string, name: string, children: CategoryNode[] = []): CategoryNode {
  return { id: slug, name, nameEn: name, slug, parentId: null, children };
}

const CATEGORIES: CategoryNode[] = [
  node('rumah', 'Rumah', [node('dapur', 'Dapur'), node('kamar', 'Kamar')]),
  node('mainan', 'Mainan', [node('puzzle', 'Puzzle')]),
  node('kosong', 'Kategori Kosong', [node('kosong-anak', 'Anak Kosong')]),
  node('gadget', 'Gadget'),
];

const FACETS = {
  categorySlugs: {
    rumah: 5,
    dapur: 3,
    kamar: 2,
    mainan: 4,
    puzzle: 4,
    gadget: 7,
  },
};

const BASE: LibraryQuery = { urut: 'populer', halaman: 1, batas: 12 };

function renderFilters(query: LibraryQuery = BASE, onChange = vi.fn(), onReset = vi.fn()) {
  render(
    <NextIntlClientProvider locale="id" messages={id}>
      <LibraryFilters
        query={query}
        categories={CATEGORIES}
        facets={FACETS}
        onChange={onChange}
        onReset={onReset}
      />
    </NextIntlClientProvider>,
  );
  return { onChange, onReset };
}

describe('LibraryFilters category accordion', () => {
  it('parents with children are aria-expanded buttons and hide subcategories until opened', async () => {
    const user = userEvent.setup();
    renderFilters();

    const rumah = screen.getByRole('button', { name: /^Rumah/ });
    expect(rumah.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: /^Dapur/ })).toBeNull();

    await user.click(rumah);
    expect(rumah.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /^Dapur/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Kamar/ })).toBeTruthy();
    // Other parents stay closed.
    expect(screen.queryByRole('button', { name: /^Puzzle/ })).toBeNull();

    await user.click(rumah);
    expect(rumah.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: /^Dapur/ })).toBeNull();
  });

  it('selects a subcategory and the parent itself via an "all in parent" row', async () => {
    const user = userEvent.setup();
    const { onChange } = renderFilters();

    await user.click(screen.getByRole('button', { name: /^Rumah/ }));
    await user.click(screen.getByRole('button', { name: /^Semua Rumah/ }));
    expect(onChange).toHaveBeenLastCalledWith({ kategori: 'rumah' });
    await user.click(screen.getByRole('button', { name: /^Dapur/ }));
    expect(onChange).toHaveBeenLastCalledWith({ kategori: 'dapur' });
  });

  it('opens the parent of a selected subcategory automatically', () => {
    renderFilters({ ...BASE, kategori: 'puzzle' });

    expect(screen.getByRole('button', { name: /^Mainan/ }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /^Puzzle/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /^Rumah/ }).getAttribute('aria-expanded')).toBe('false');
  });

  it('does not render categories whose facet count is 0 unless selected', () => {
    const { unmount } = render(
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryFilters
          query={BASE}
          categories={CATEGORIES}
          facets={FACETS}
          onChange={vi.fn()}
          onReset={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole('button', { name: /^Kategori Kosong/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Gadget/ })).toBeTruthy();
    unmount();

    renderFilters({ ...BASE, kategori: 'kosong-anak' });
    expect(screen.getByRole('button', { name: /^Kategori Kosong/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Anak Kosong/ })).toBeTruthy();
  });
});

describe('LibraryFilters absent facet keys', () => {
  it('treats categories missing from a non-empty facets object as empty', () => {
    renderFilters();
    expect(screen.queryByRole('button', { name: /^Kategori Kosong/ })).toBeNull();
  });

  it('keeps a parent with 0 own items visible when a child has items', async () => {
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryFilters
          query={BASE}
          categories={CATEGORIES}
          facets={{ categorySlugs: { puzzle: 2 } }}
          onChange={vi.fn()}
          onReset={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole('button', { name: /^Rumah/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Mainan/ }));
    expect(screen.getByRole('button', { name: /^Puzzle/ })).toBeTruthy();
  });

  it('shows every category when facets are unavailable', () => {
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <LibraryFilters
          query={BASE}
          categories={CATEGORIES}
          facets={{}}
          onChange={vi.fn()}
          onReset={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    for (const name of [/^Rumah/, /^Mainan/, /^Kategori Kosong/, /^Gadget/]) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
  });
});

describe('LibraryFilters touch targets', () => {
  it('rows, chips, toggles and selects are at least 44px; the reset link is neutral', () => {
    renderFilters({ ...BASE, kategori: 'dapur', material: 'PLA' });

    const categories = screen.getByRole('group', { name: 'Kategori' });
    for (const button of within(categories).getAllByRole('button')) {
      expect(button.className, button.textContent ?? '').toContain('min-h-11');
    }

    const pressed = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
    expect(pressed.length).toBeGreaterThan(8);
    for (const chip of pressed) expect(chip.className, chip.textContent ?? '').toContain('min-h-11');

    for (const checkbox of screen.getAllByRole('checkbox')) {
      expect(checkbox.closest('label')?.className).toContain('min-h-11');
    }

    for (const select of screen.getAllByRole('combobox')) {
      expect(select.className).toContain('h-11');
      expect(select.className).toContain('text-base');
    }

    const clear = screen.getByRole('button', { name: 'Hapus filter' });
    expect(clear.className).not.toContain('text-racing');
    expect(clear.className).toContain('min-h-11');
  });
});
