import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { HomeFaq } from './home-faq.tsx';

vi.mock('@/i18n/navigation.ts', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={String(href)} {...rest}>
      {children}
    </a>
  ),
}));

function renderIt(locale: 'id' | 'en' = 'id') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      <HomeFaq />
    </NextIntlClientProvider>,
  );
}

describe('HomeFaq', () => {
  it('renders six closed details, each with a summary at least 44 px tall and a focus ring', () => {
    const { container } = renderIt();
    const section = screen.getByRole('region', { name: 'Pertanyaan umum' });
    const details = section.querySelectorAll('details');
    expect(details).toHaveLength(6);
    for (const d of details) {
      const summary = d.querySelector('summary');
      expect(summary).not.toBeNull();
      expect(summary?.className).toContain('min-h-11');
      expect(summary?.className).toContain('focus-visible:');
    }
    expect(container.querySelectorAll('details[open]')).toHaveLength(0);
  });

  it('states the written facts: formats and limits, manual review, payment, shipping, refund', () => {
    const { container } = renderIt();
    const text = container.textContent ?? '';
    expect(text).toContain('STL, 3MF, dan OBJ');
    expect(text).toContain('100 MB per file');
    expect(text).toContain('review manual');
    expect(text).toContain('ditolak dengan alasan yang jelas');
    expect(text).toContain('QRIS');
    expect(text).toContain('J&T');
    expect(text).toContain('Refund diproses manual');
  });

  it('says FDM prints are not claimed food-safe', () => {
    renderIt();
    expect(screen.getByText(/tidak diklaim food-safe/)).toBeInTheDocument();
  });

  it('links to the policies page', () => {
    const { container } = renderIt();
    const links = within(container).getAllByRole('link', { name: 'Baca kebijakan toko' });
    expect(links.length).toBeGreaterThanOrEqual(1);
    for (const l of links) expect(l).toHaveAttribute('href', '/kebijakan');
  });

  it('has English copy', () => {
    renderIt('en');
    expect(screen.getByRole('region', { name: 'Common questions' })).toBeInTheDocument();
    expect(screen.getByText(/not claimed to be food-safe/)).toBeInTheDocument();
  });
});
