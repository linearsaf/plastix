import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import type { CategoryNode } from '../../lib/server/library.ts';
import { CategoryRail } from './category-rail.tsx';

function node(slug: string, name: string, children: CategoryNode[] = []): CategoryNode {
  return { id: slug, name, nameEn: name, slug, parentId: null, children };
}

const CATEGORIES: CategoryNode[] = [
  ...Array.from({ length: 11 }, (_, i) => node(`kat-${i}`, `Kategori ${i}`)),
  node('gadget-elektronik', 'Gadget & Elektronik', [node('stand', 'Stand')]),
];

function renderRail(value: string | undefined, onChange = vi.fn()) {
  render(
    <NextIntlClientProvider locale="id" messages={id}>
      <CategoryRail categories={CATEGORIES} value={value} onChange={onChange} />
    </NextIntlClientProvider>,
  );
  return onChange;
}

describe('CategoryRail', () => {
  afterEach(() => {
    delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
  });

  it('is hidden from lg, where the sidebar already lists categories', () => {
    renderRail(undefined);
    expect(screen.getByTestId('category-rail').className).toContain('lg:hidden');
  });

  it('scrolls the rail horizontally to a deep selection', () => {
    const scrollTo = vi.fn();
    HTMLElement.prototype.scrollTo = scrollTo as unknown as HTMLElement['scrollTo'];
    renderRail('kat-9');
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: expect.any(Number) }));
  });

  it('renders "Semua" plus every top-level category', () => {
    renderRail(undefined);
    expect(screen.getAllByRole('button')).toHaveLength(13);
    expect(screen.getByRole('button', { name: 'Semua' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('reports the slug on click and clears on "Semua"', async () => {
    const user = userEvent.setup();
    const onChange = renderRail(undefined);
    await user.click(screen.getByRole('button', { name: 'Gadget & Elektronik' }));
    expect(onChange).toHaveBeenCalledWith('gadget-elektronik');
    await user.click(screen.getByRole('button', { name: 'Semua' }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it('marks the parent pressed when a subcategory is selected', () => {
    renderRail('stand');
    expect(screen.getByRole('button', { name: 'Gadget & Elektronik' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'Semua' }).getAttribute('aria-pressed')).toBe('false');
  });
});
