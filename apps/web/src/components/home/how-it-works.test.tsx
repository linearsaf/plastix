import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { HowItWorks } from './how-it-works.tsx';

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
      <HowItWorks />
    </NextIntlClientProvider>,
  );
}

describe('HowItWorks', () => {
  it('is a labelled section with an ordered list of the four steps', () => {
    renderIt();
    const section = screen.getByRole('region', { name: 'Cara kerja' });
    const list = within(section).getByRole('list');
    expect(list.tagName).toBe('OL');
    const steps = within(list).getAllByRole('listitem');
    expect(steps).toHaveLength(4);
    expect(steps[0]).toHaveTextContent('Unggah atau pilih');
    expect(steps[0]).toHaveTextContent('STL, 3MF, atau OBJ');
    expect(steps[0]).toHaveTextContent('100 MB');
    expect(steps[0]).toHaveTextContent('6 pemeriksaan otomatis');
    expect(steps[1]).toHaveTextContent('QRIS');
    expect(steps[1]).toHaveTextContent('virtual account');
    expect(steps[1]).toHaveTextContent('e-wallet');
    expect(steps[2]).toHaveTextContent('Bambu Lab P1S');
    expect(steps[3]).toHaveTextContent('J&T');
    expect(steps[3]).toHaveTextContent('resi');
  });

  it('links to the how-it-works page', () => {
    renderIt();
    expect(screen.getByRole('link', { name: /Selengkapnya/ })).toHaveAttribute('href', '/cara-kerja');
  });

  it('has English copy for the same four steps', () => {
    renderIt('en');
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('region', { name: 'How it works' })).toBeInTheDocument();
  });
});
