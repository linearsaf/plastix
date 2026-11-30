import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import type { CartSnapshot } from '../../lib/server/cart.ts';
import { CartView } from './cart-view.tsx';

const POPULATED: CartSnapshot = {
  items: [
    {
      id: 'item-1',
      itemType: 'LIBRARY_PRINT',
      modelFileId: 'model-1',
      catalogItemId: 'cat-1',
      slug: 'stand-hp-meja-p1s',
      title: 'Stand HP Meja P1S',
      titleEn: 'Desk Phone Stand P1S',
      thumbnailKey: null,
      materialCode: 'PLA',
      materialName: 'PLA',
      presetCode: 'standar',
      presetName: 'Standar',
      filamentId: 'fil-1',
      filamentName: 'Hitam Matte',
      filamentHex: '#18181b',
      slotFilamentIds: ['fil-1'],
      quantity: 1,
      weightG: 28,
      printTimeSeconds: 3600,
      dimensionsMm: [70, 80, 77],
      unitPriceIdr: 25_000,
      linePriceIdr: 25_000,
      provisional: true,
      needsReview: false,
      quoteExpired: false,
      rejected: false,
      rejectionReason: null,
      priceOverridden: false,
      colourUnavailable: false,
    },
  ],
  itemCount: 1,
  subtotalIdr: 25_000,
  provisional: true,
  checkoutBlockedReasons: [],
};

describe('CartView', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a reviewer rejection with its reason and holds checkout', () => {
    const base = POPULATED.items[0];
    if (!base) throw new Error('fixture item missing');
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <CartView
          initialCart={{
            ...POPULATED,
            checkoutBlockedReasons: ['rejected'],
            items: [
              {
                ...base,
                itemType: 'UPLOAD_PRINT',
                slug: null,
                rejected: true,
                rejectionReason: 'Dinding terlalu tipis',
                unitPriceIdr: 0,
                linePriceIdr: 0,
              },
            ],
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('Ditolak')).toBeTruthy();
    expect(screen.getByText('Alasan: Dinding terlalu tipis')).toBeTruthy();
    expect(screen.getByText('Tidak dapat dicetak')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('ditolak setelah ditinjau');
    expect(screen.queryByRole('link', { name: 'Lanjut ke checkout' })).toBeNull();
  });

  it('recalculates an expired upload line and shows the fresh price', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const base = POPULATED.items[0];
    if (!base) throw new Error('fixture item missing');
    const expired = { ...base, itemType: 'UPLOAD_PRINT' as const, slug: null, quoteExpired: true };
    const fresh = { ...expired, quoteExpired: false, linePriceIdr: 31_000 };
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ jobId: `slice-${'a'.repeat(40)}` }), { status: 202 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ state: 'pending' }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            state: 'done',
            cart: { ...POPULATED, items: [fresh], subtotalIdr: 31_000, checkoutBlockedReasons: [] },
          }),
          { status: 200 },
        ),
      );
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <CartView
          initialCart={{ ...POPULATED, items: [expired], checkoutBlockedReasons: ['quote_expired'] }}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Hitung ulang/ }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_100);
    });
    await waitFor(() => expect(screen.getByTestId('cart-subtotal').textContent).toBe('Rp 31.000'));
    expect(spy.mock.calls[0]?.[0]).toBe('/api/cart/items/item-1/requote');
    expect(spy.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(String(spy.mock.calls[1]?.[0])).toContain('/api/cart/items/item-1/requote?jobId=slice-');
    expect(screen.queryByRole('button', { name: /Hitung ulang/ })).toBeNull();
    vi.useRealTimers();
  });

  it('offers "Minta review ulang" only on an expired reviewed price, then shows it waiting', async () => {
    const base = POPULATED.items[0];
    if (!base) throw new Error('fixture item missing');
    const review = {
      ...base,
      itemType: 'UPLOAD_PRINT' as const,
      slug: null,
      priceOverridden: true,
      unitPriceIdr: 85_000,
      linePriceIdr: 85_000,
    };
    const waiting = {
      ...review,
      priceOverridden: false,
      quoteExpired: false,
      needsReview: true,
      linePriceIdr: 0,
    };
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          ...POPULATED,
          items: [waiting],
          subtotalIdr: 0,
          checkoutBlockedReasons: ['needs_review'],
        }),
        { status: 200 },
      ),
    );
    const view = (item: typeof review) => (
      <NextIntlClientProvider locale="id" messages={id}>
        <CartView initialCart={{ ...POPULATED, items: [item] }} />
      </NextIntlClientProvider>
    );
    const { unmount } = render(view({ ...review, quoteExpired: false }));
    expect(screen.queryByRole('button', { name: 'Minta review ulang' })).toBeNull();
    unmount();

    render(view({ ...review, quoteExpired: true }));
    expect(screen.queryByRole('button', { name: /Hitung ulang/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Minta review ulang' }));
    await waitFor(() => expect(screen.getByText('Menunggu review')).toBeTruthy());
    expect(spy.mock.calls[0]?.[0]).toBe('/api/cart/items/item-1/review-request');
    expect(spy.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(screen.queryByRole('button', { name: 'Minta review ulang' })).toBeNull();
  });

  it('shows the print duration for the whole quantity', () => {
    const base = POPULATED.items[0];
    if (!base) throw new Error('fixture item missing');
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <CartView initialCart={{ ...POPULATED, items: [{ ...base, printTimeSeconds: 3600, quantity: 3 }] }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('3 j 0 m')).toBeTruthy();
  });

  it('shows empty state with library and upload links', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [],
          itemCount: 0,
          subtotalIdr: 0,
          provisional: true,
          checkoutBlockedReasons: ['empty'],
        }),
        { status: 200 },
      ),
    );

    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <CartView />
      </NextIntlClientProvider>,
    );

    await waitFor(() => expect(screen.getByText('Keranjang masih kosong')).toBeTruthy());
    expect(screen.getByRole('link', { name: 'Jelajahi Library' }).getAttribute('href')).toBe('/id/library');
    expect(screen.getByRole('link', { name: 'Unggah file' }).getAttribute('href')).toBe('/id/unggah');
  });

  it('updates quantity, links to /checkout when clear, and removes items cleanly', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...POPULATED,
            itemCount: 2,
            subtotalIdr: 45_000,
            items: [{ ...POPULATED.items[0], quantity: 2, linePriceIdr: 45_000 }],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [],
            itemCount: 0,
            subtotalIdr: 0,
            provisional: true,
            checkoutBlockedReasons: ['empty'],
          }),
          { status: 200 },
        ),
      );

    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <CartView initialCart={POPULATED} />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId('cart-subtotal').textContent).toBe('Rp 25.000');
    expect(screen.getByRole('link', { name: 'Lanjut ke checkout' }).getAttribute('href')).toBe(
      '/id/checkout',
    );

    await user.click(screen.getByRole('button', { name: 'Jumlah +' }));
    await waitFor(() => expect(screen.getByTestId('cart-subtotal').textContent).toBe('Rp 45.000'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/cart/items/item-1',
      expect.objectContaining({ method: 'PATCH' }),
    );

    await user.click(screen.getByRole('button', { name: 'Hapus' }));
    await waitFor(() => expect(screen.getByText('Keranjang masih kosong')).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith('/api/cart/items/item-1', { method: 'DELETE' });
  });

  it('disables checkout and warns when an upload item needs review or is expired', () => {
    const baseItem = POPULATED.items[0];
    if (!baseItem) throw new Error('missing populated fixture');
    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <CartView
          initialCart={{
            ...POPULATED,
            checkoutBlockedReasons: ['needs_review'],
            items: [
              {
                ...baseItem,
                itemType: 'UPLOAD_PRINT',
                slug: null,
                needsReview: true,
                linePriceIdr: 0,
              },
            ],
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(
      screen.getByText('Ada item yang masih perlu ditinjau admin sebelum checkout dibuka.'),
    ).toBeTruthy();
    const cta = screen.getByRole('button', { name: 'Lanjut ke checkout' });
    expect((cta as HTMLButtonElement).disabled).toBe(true);
  });
});
