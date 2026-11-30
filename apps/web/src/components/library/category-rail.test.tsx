import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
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
