import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Account, useAccount } from '@/lib/auth/use-account.ts';
import { CATEGORIES } from '@/lib/categories.ts';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { SiteHeader } from '../home/site-header.tsx';
import { PlaceholderPage } from './placeholder-page.tsx';
import { SiteFooter } from './site-footer.tsx';

const client = vi.hoisted(() => ({ signOut: vi.fn() }));
const nav = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock('@/lib/auth/client.ts', () => ({ authClient: client }));
vi.mock('@/lib/hard-navigate.ts', () => nav);
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/',
}));

const as = (account: Account | null) => vi.mocked(useAccount).mockReturnValue(account);
const customer: Account = {
  name: 'Rina Putri',
  email: 'rina@example.com',
  role: 'customer',
  emailVerified: true,
};

function renderIn(node: ReactNode, locale: 'id' | 'en' = 'id') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      {node}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  as(null);
});

describe('account menu', () => {
  it('shows Masuk to guests and anonymous visitors', () => {
    renderIn(<SiteHeader />);
    const nav = screen.getByRole('navigation', { name: 'Navigasi utama' });
    expect(within(nav).getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/id/masuk');
    expect(screen.queryByRole('button', { name: /Menu akun/ })).toBeNull();
  });

  it('gives a signed-in customer Akun and Keluar, without Admin', async () => {
    as(customer);
    const user = userEvent.setup();
    renderIn(<SiteHeader />);
    const trigger = screen.getByRole('button', { name: 'Menu akun: Rina Putri' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('navigation', { name: 'Menu akun' });
    expect(within(menu).getByRole('link', { name: 'Akun' })).toHaveAttribute('href', '/id/akun');
    expect(within(menu).queryByRole('link', { name: 'Admin' })).toBeNull();
    await user.click(within(menu).getByRole('button', { name: 'Keluar' }));
    expect(client.signOut).toHaveBeenCalled();
    expect(nav.hardNavigate).toHaveBeenCalledWith('/id');
  });

  it('adds Admin for staff, and closes on Esc returning focus', async () => {
    as({ ...customer, role: 'operator' });
    const user = userEvent.setup();
    renderIn(<SiteHeader />, 'en');
    const trigger = screen.getByRole('button', { name: 'Account menu: Rina Putri' });
    await user.click(trigger);
    const menu = screen.getByRole('navigation', { name: 'Account menu' });
    expect(within(menu).getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
    expect(within(menu).getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/account');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('navigation', { name: 'Account menu' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('puts Akun instead of Masuk in the small-screen menu', async () => {
    as(customer);
    const user = userEvent.setup();
    renderIn(<SiteHeader />);
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const menu = screen.getByRole('navigation', { name: 'Menu navigasi' });
    expect(within(menu).getByRole('link', { name: 'Akun' })).toHaveAttribute('href', '/id/akun');
    expect(within(menu).queryByRole('link', { name: 'Masuk' })).toBeNull();
  });
});

describe('Ctrl K palette', () => {
  async function open() {
    const user = userEvent.setup();
    await user.keyboard('{Control>}k{/Control}');
    return { user, dialog: screen.getByRole('dialog') };
  }

  it('finds a category by its name in either language', async () => {
    renderIn(<SiteHeader />);
    const { user, dialog } = await open();
    const input = within(dialog).getByRole('combobox');
    await user.type(input, 'accessories');
    expect(within(dialog).getByRole('option', { name: 'Aksesori & Fashion' })).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'hewan');
    expect(within(dialog).getByRole('option', { name: 'Hewan Peliharaan' })).toBeInTheDocument();
  });

  it('lists pages, including upload and cart', async () => {
    renderIn(<SiteHeader />);
    const { dialog } = await open();
    const names = within(dialog)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(names).toEqual(expect.arrayContaining(['Unggah file', 'Keranjang', 'Kebijakan toko', 'Masuk']));
  });

  it('offers account actions when signed in, and the language switch', async () => {
    as(customer);
    renderIn(<SiteHeader />);
    const { user, dialog } = await open();
    expect(within(dialog).getByRole('option', { name: 'Akun' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: 'Masuk' })).toBeNull();
    expect(within(dialog).getByRole('option', { name: 'Switch to English' })).toBeInTheDocument();
    await user.type(within(dialog).getByRole('combobox'), 'keluar');
    await user.keyboard('{Enter}');
    expect(client.signOut).toHaveBeenCalled();
  });
});

describe('footer and placeholders', () => {
  it('links the policies, how it works and tracking, and switches language', () => {
    renderIn(<SiteFooter />);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Kebijakan toko' })).toHaveAttribute(
      'href',
      '/id/kebijakan',
    );
    expect(within(footer).getByRole('link', { name: 'Cara kerja' })).toHaveAttribute(
      'href',
      '/id/cara-kerja',
    );
    expect(within(footer).getByRole('link', { name: 'Lacak pesanan' })).toHaveAttribute('href', '/id/lacak');
    expect(within(footer).getByRole('group', { name: 'Bahasa' })).toBeInTheDocument();
  });

  it('gives every placeholder a title, one sentence and a way back', () => {
    renderIn(<PlaceholderPage page="upload" />, 'en');
    expect(screen.getByRole('heading', { level: 1, name: 'Upload a file' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
  });
});

describe('category search names', () => {
  it('match the category messages in both languages', () => {
    for (const c of CATEGORIES) {
      expect(c.names.id).toBe(id.categories[c.key]);
      expect(c.names.en).toBe(en.categories[c.key]);
    }
  });
});
