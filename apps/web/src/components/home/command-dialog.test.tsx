import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { SiteHeader } from './site-header.tsx';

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

const dialog = () => screen.getByRole('dialog', { name: /cari|search/i });

describe('command dialog', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens with Ctrl K, filters case-insensitively and closes on Esc, returning focus', async () => {
    const user = userEvent.setup();
    renderHeader();
    const trigger = screen.getAllByRole('button', { name: 'Cari model siap cetak…' })[0] as HTMLElement;
    expect(screen.queryByRole('dialog')).toBeNull();

    trigger.focus();
    await user.keyboard('{Control>}k{/Control}');
    expect(dialog().hasAttribute('open')).toBe(true);
    // 7 pages (upload, library, cart, track, how, policies, sign in) + 12 categories + language switch.
    expect(within(dialog()).getAllByRole('option')).toHaveLength(7 + 12 + 1);

    await user.keyboard('ORGAN');
    const options = within(dialog()).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Organizer & Penyimpanan']);
    expect(options[0]?.getAttribute('href')).toBe('/id/library?kategori=organizer-penyimpanan');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('also opens with Cmd K and by clicking the search field', async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.keyboard('{Meta>}k{/Meta}');
    expect(dialog()).toBeTruthy();
    await user.keyboard('{Escape}');
    await user.click(screen.getAllByRole('button', { name: 'Cari model siap cetak…' })[0] as HTMLElement);
    expect(dialog()).toBeTruthy();
  });

  it('closes on a click on the backdrop but not inside the panel', async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.keyboard('{Control>}k{/Control}');
    await user.click(within(dialog()).getByRole('combobox'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    await user.click(dialog());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves a roving highlight with the arrow keys and follows the item with Enter', async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.keyboard('{Control>}k{/Control}');
    const input = within(dialog()).getByRole('combobox');
    const options = within(dialog()).getAllByRole('option');
    expect(input.getAttribute('aria-activedescendant')).toBe(options[0]?.id);

    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(options[2]?.getAttribute('aria-selected')).toBe('true');
    expect(options[0]?.getAttribute('aria-selected')).toBe('false');
    await user.keyboard('{ArrowUp}');
    expect(options[1]?.getAttribute('aria-selected')).toBe('true');

    const click = vi.fn((event: Event) => event.preventDefault());
    options[1]?.addEventListener('click', click);
    await user.keyboard('{Enter}');
    expect(click).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('zzzz');
    expect(within(dialog()).queryAllByRole('option')).toHaveLength(0);
    expect(within(dialog()).getByText(/Tidak ada hasil/)).toBeTruthy();
  });

  it('advertises both shortcuts on the search field', () => {
    renderHeader();
    const field = screen.getAllByRole('button', { name: 'Cari model siap cetak…' })[0];
    expect(field?.getAttribute('aria-keyshortcuts')).toBe('Control+K Meta+K');
  });

  it('offers an ID · EN switch that links the other locale', () => {
    renderHeader();
    const switcher = screen.getByRole('group', { name: 'Bahasa' });
    expect(within(switcher).getByRole('link', { name: 'English' }).getAttribute('href')).toBe('/en');
    expect(
      within(switcher).getByRole('link', { name: 'Bahasa Indonesia' }).getAttribute('aria-current'),
    ).toBe('true');
  });

  it('fetches live catalog suggestions from /api/library/suggest', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).startsWith('/api/library/suggest')) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                id: 'cat-1',
                slug: 'stand-hp-meja-p1s',
                title: 'Stand HP Meja P1S',
                titleEn: 'Desk Phone Stand P1S',
                categoryNames: ['Gadget & Elektronik'],
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ itemCount: 0 }), { status: 200 });
    });

    const user = userEvent.setup();
    renderHeader();
    await user.keyboard('{Control>}k{/Control}');
    await user.keyboard('stand');

    await waitFor(() =>
      expect(within(dialog()).getByRole('option', { name: 'Stand HP Meja P1S' })).toBeTruthy(),
    );
    expect(within(dialog()).getByRole('option', { name: 'Stand HP Meja P1S' }).getAttribute('href')).toBe(
      '/id/library/stand-hp-meja-p1s',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/library/suggest?q=stand',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });
});
