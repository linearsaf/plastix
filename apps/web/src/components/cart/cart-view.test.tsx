import { render, screen, waitFor } from '@testing-library/react';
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
      unitPriceIdr: 25_000,
      linePriceIdr: 25_000,
      provisional: true,
    },
  ],
  itemCount: 1,
  subtotalIdr: 25_000,
  provisional: true,
};

describe('CartView', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows empty state with library and upload links', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [], itemCount: 0, subtotalIdr: 0, provisional: true }), {
        status: 200,
      }),
    );

    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <CartView />
      </NextIntlClientProvider>,
    );

    await waitFor(() => expect(screen.getByText('Keranjang masih kosong')).toBeTruthy());
    expect(screen.getByRole('link', { name: 'Jelajahi Library' }).getAttribute('href')).toBe('/library');
    expect(screen.getByRole('link', { name: 'Unggah file' }).getAttribute('href')).toBe('/unggah');
  });

  it('updates quantity and removes items cleanly', async () => {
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
        new Response(JSON.stringify({ items: [], itemCount: 0, subtotalIdr: 0, provisional: true }), {
          status: 200,
        }),
      );

    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <CartView initialCart={POPULATED} />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId('cart-subtotal').textContent).toBe('Rp 25.000');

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
});
