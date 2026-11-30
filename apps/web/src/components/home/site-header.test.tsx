import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { isApplePlatform, SiteHeader } from './site-header.tsx';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/',
}));

function renderHeader(locale: 'id' | 'en' = 'id') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      <SiteHeader />
    </NextIntlClientProvider>,
  );
}

describe('mobile menu', () => {
  it('opens from the Menu button with Library, track order and sign-in, and closes on Esc returning focus', async () => {
    const user = userEvent.setup();
    renderHeader();
    const button = screen.getByRole('button', { name: 'Menu' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('navigation', { name: 'Menu navigasi' })).toBeNull();

    await user.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getByRole('navigation', { name: 'Menu navigasi' });
    const links = within(menu).getAllByRole('link');
    expect(links.slice(0, 3).map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Library', '/id/library'],
      ['Lacak pesanan', '/id/lacak'],
      ['Masuk', '/id/masuk'],
    ]);
    expect(document.activeElement).toBe(links[0]);

    // Below sm the language switch is folded into the menu.
    expect(within(menu).getByRole('group', { name: 'Bahasa' })).toBeTruthy();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('navigation', { name: 'Menu navigasi' })).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('closes when a link is followed or the page is pressed elsewhere, and speaks English', async () => {
    const user = userEvent.setup();
    renderHeader('en');
    const button = screen.getByRole('button', { name: 'Menu' });
    await user.click(button);
    const menu = screen.getByRole('navigation', { name: 'Navigation menu' });
    expect(within(menu).getByRole('link', { name: 'Track order' })).toBeTruthy();
    await user.click(document.body);
    expect(screen.queryByRole('navigation', { name: 'Navigation menu' })).toBeNull();

    await user.click(button);
    await user.click(
      within(screen.getByRole('navigation', { name: 'Navigation menu' })).getByRole('link', {
        name: 'Sign in',
      }),
    );
    expect(screen.queryByRole('navigation', { name: 'Navigation menu' })).toBeNull();
  });
});

describe('touch targets', () => {
  it('keeps the navbar controls at 38 px', () => {
    renderHeader();
    const search = screen.getAllByRole('button', { name: 'Cari model siap cetak…' });
    // The compact icon button (below md) is the one that hides at md; the field above it is a desktop mouse target.
    expect(search.find((b) => /\bmd:hidden\b/.test(b.className))?.className).toMatch(/\bsize-\[38px\]/);
    expect(screen.getByRole('button', { name: 'Menu' }).className).toMatch(/\bsize-\[38px\]/);
    expect(screen.getByRole('link', { name: 'Taktils, ke beranda' }).className).toMatch(/\bh-\[38px\]/);
    expect(screen.getByRole('link', { name: /Keranjang/ }).className).toMatch(/\bh-\[38px\]/);
  });
});

describe('search shortcut key cap', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads macOS from User-Agent Client Hints', () => {
    vi.stubGlobal('navigator', { userAgentData: { platform: 'macOS' }, platform: '', userAgent: '' });
    expect(isApplePlatform()).toBe(true);
  });

  it('falls back to navigator.platform, and leaves Windows on Ctrl', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' });
    expect(isApplePlatform()).toBe(true);
    vi.stubGlobal('navigator', { userAgentData: { platform: 'Windows' }, platform: 'Win32', userAgent: '' });
    expect(isApplePlatform()).toBe(false);
  });
});
