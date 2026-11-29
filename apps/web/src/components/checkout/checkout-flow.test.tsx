import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CartSnapshot } from '@/lib/server/cart.ts';
import messages from '../../../messages/id.json' with { type: 'json' };
import { CheckoutFlow } from './checkout-flow.tsx';

const pushMock = vi.fn();

vi.mock('@/i18n/navigation.ts', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={typeof href === 'string' ? href : '/keranjang'}>{children}</a>
  ),
  useRouter: () => ({ push: pushMock }),
}));

const sampleCart: CartSnapshot = {
  items: [
    {
      id: 'item-1',
      itemType: 'LIBRARY_PRINT',
      modelFileId: 'mod-1',
      catalogItemId: 'cat-1',
      slug: 'stand-hp-meja-p1s',
      title: 'Stand HP Meja P1S',
      titleEn: 'Desk Phone Stand P1S',
      thumbnailKey: null,
      materialCode: 'PLA',
      materialName: 'PLA',
      presetCode: 'DRAFT',
      presetName: 'Draf',
      filamentId: 'fil-1',
      filamentName: 'Hitam Matte',
      filamentHex: null,
      slotFilamentIds: ['fil-1'],
      quantity: 1,
      weightG: 32,
      printTimeSeconds: 3600,
      dimensionsMm: [90, 70, 50],
      needsReview: false,
      quoteExpired: false,
      rejected: false,
      rejectionReason: null,
      priceOverridden: false,
      colourUnavailable: false,
      unitPriceIdr: 25_000,
      linePriceIdr: 25_000,
      provisional: true,
    },
  ],
  itemCount: 1,
  subtotalIdr: 25_000,
  provisional: true,
  checkoutBlockedReasons: [],
};

function mockFetchHandlers() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.startsWith('/api/shipping/destinations')) {
      return new Response(
        JSON.stringify({
          destinations: [{ id: '60275', label: 'Surabaya, Jawa Timur, 60275', zipCode: '60275' }],
        }),
        { status: 200 },
      );
    }
    if (url === '/api/shipping/rates' && init?.method === 'POST') {
      return new Response(
        JSON.stringify({
          parcel: {
            actualWeightG: 112,
            volumetricWeightG: 150,
            billableWeightGrams: 150,
            sizeMm: [90, 70, 50],
          },
          services: [
            {
              courier: 'jnt',
              service: 'EZ',
              description: 'J&T Express Regular',
              costIdr: 14_000,
              etd: '2-3 hari',
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.startsWith('/api/checkout/methods')) {
      return new Response(
        JSON.stringify({
          simulator: true,
          methods: [
            {
              paymentMethod: 'SP',
              paymentName: 'QRIS (ShopeePay / All E-Wallets)',
              paymentImage: '',
              totalFee: 0,
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url === '/api/checkout' && init?.method === 'POST') {
      return new Response(
        JSON.stringify({
          order: { orderNumber: 'PLX-20261129-ABCDEF' },
        }),
        { status: 201 },
      );
    }
    return new Response(JSON.stringify({}), { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('CheckoutFlow', () => {
  beforeEach(() => {
    pushMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('fills new address, quotes J&T rates & Duitku methods, submits order and navigates to /pesanan/[orderNumber]', async () => {
    const fetchMock = mockFetchHandlers();

    render(
      <NextIntlClientProvider locale="id" messages={messages}>
        <CheckoutFlow
          cart={sampleCart}
          savedAddresses={[]}
          checkoutAllowed={true}
          estimatedShipDate="2026-12-01"
        />
      </NextIntlClientProvider>,
    );

    fireEvent.change(screen.getByLabelText('Nama penerima'), { target: { value: 'Safa Pembeli' } });
    fireEvent.change(screen.getByLabelText('Nomor WhatsApp / HP'), {
      target: { value: '081234567890' },
    });
    fireEvent.change(screen.getByLabelText('Alamat lengkap'), {
      target: { value: 'Jl. Basuki Rahmat No. 12' },
    });
    fireEvent.change(screen.getByLabelText('Cari kota atau kecamatan tujuan'), {
      target: { value: 'Surabaya' },
    });

    const option = await screen.findByRole('button', { name: 'Surabaya, Jawa Timur, 60275' });
    fireEvent.click(option);

    await waitFor(() => {
      expect(screen.getByText('J&T Express Regular (EZ)')).toBeTruthy();
      expect(screen.getByTestId('checkout-total').textContent).toContain('39.000');
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /QRIS \(ShopeePay \/ All E-Wallets\)/ })).toBeTruthy();
    });

    const submit = screen.getByRole('button', { name: 'Buat pesanan & bayar' });
    expect((submit as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(submit);

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith({
        pathname: '/pesanan/[orderNumber]',
        params: { orderNumber: 'PLX-20261129-ABCDEF' },
      });
    });

    const checkoutCall = fetchMock.mock.calls.find((c) => c[0] === '/api/checkout');
    expect(checkoutCall).toBeDefined();
  });

  it('disables checkout CTA with banner when softLaunch blocks account', async () => {
    mockFetchHandlers();

    render(
      <NextIntlClientProvider locale="id" messages={messages}>
        <CheckoutFlow
          cart={sampleCart}
          savedAddresses={[]}
          checkoutAllowed={false}
          estimatedShipDate="2026-12-01"
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByText('Checkout saat soft launch hanya dibuka untuk email undangan.')).toBeTruthy();
    const submit = screen.getByRole('button', { name: 'Buat pesanan & bayar' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
  });
});
