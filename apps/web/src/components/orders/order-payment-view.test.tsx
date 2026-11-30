import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SerializedCustomerOrder } from '@/lib/orders-types.ts';
import messages from '../../../messages/id.json' with { type: 'json' };
import { OrderPaymentView } from './order-payment-view.tsx';

function makeOrder(overrides: Partial<SerializedCustomerOrder> = {}): SerializedCustomerOrder {
  const created = '2026-11-29T05:00:00.000Z';
  const expires = new Date(Date.now() + 3600_000).toISOString();
  return {
    id: 'ord-1',
    orderNumber: 'PLX-20261129-112233',
    status: 'awaiting_payment',
    subtotalIdr: 25_000,
    shippingCostIdr: 14_000,
    totalIdr: 39_000,
    shippingAddressSnapshotJson: {
      recipientName: 'Safa Pembeli',
      phone: '08123456789',
      street: 'Jl. Basuki Rahmat 12',
      destinationId: '60275',
      provinceName: 'Jawa Timur',
      cityName: 'Surabaya',
      districtName: 'Tegalsari',
      postalCode: '60275',
    },
    estimatedCompletionAt: '2026-12-02T10:00:00.000Z',
    paymentExpiresAt: expires,
    customerNotes: null,
    paidAt: null,
    createdAt: created,
    items: [
      {
        id: 'oi-1',
        itemType: 'LIBRARY_PRINT',
        title: 'Stand HP Meja P1S',
        quantity: 1,
        estimatedWeightG: 32,
        estimatedTimeSeconds: 3600,
        lockedUnitPriceIdr: 25_000,
        lockedLineTotalIdr: 25_000,
        pricingSnapshotJson: {
          materialName: 'PLA',
          presetName: 'Draf',
        },
      },
    ],
    payment: {
      id: 'pay-1',
      gateway: 'DUITKU',
      gatewayRef: 'DEV-PLX-20261129-112233',
      paymentMethod: 'SP',
      amountIdr: 39_000,
      status: 'PENDING',
      paymentUrl: null,
      qrString: '00020101021226620014ID.CO.TAKTILS.WWW0215PLX20261129540390006304ABCD',
      vaNumber: '7001412345678',
      expiresAt: expires,
      paidAt: null,
    },
    shipment: {
      id: 'ship-1',
      courier: 'jnt',
      serviceCode: 'EZ',
      weightGrams: 112,
      volumetricWeightGrams: 150,
      shippingCostIdr: 14_000,
      awbNumber: null,
      status: 'PENDING',
      trackingStatus: null,
    },
    ...overrides,
  };
}

describe('OrderPaymentView', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ['queued', null, 'masuk antrean cetak'],
    ['printing', null, 'sedang diproduksi'],
    ['shipped', 'JP0012345678', 'Nomor resi: JP0012345678'],
    ['completed', 'JP0012345678', 'Pesanan selesai'],
  ] as const)('says where a %s order is instead of always "payment received"', (status, awb, text) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    const base = makeOrder();
    render(
      <NextIntlClientProvider locale="id" messages={messages}>
        <OrderPaymentView
          initialOrder={makeOrder({
            status,
            paidAt: '2026-11-29T06:00:00.000Z',
            ...(base.shipment ? { shipment: { ...base.shipment, awbNumber: awb } } : {}),
          })}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(new RegExp(text))).toBeInTheDocument();
  });

  it('renders QR SVG, VA copy button, countdown, and transitions to paid state with PDF invoice link on poll', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const paidOrder = makeOrder({
      status: 'paid',
      paidAt: '2026-11-29T05:05:00.000Z',
    });

    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ order: paidOrder }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <NextIntlClientProvider locale="id" messages={messages}>
        <OrderPaymentView initialOrder={makeOrder()} />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId('payment-qr-svg')).toBeTruthy();
    expect(screen.getByText('7001412345678')).toBeTruthy();
    expect(screen.getByText(/Sisa waktu bayar:/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Unduh Invoice PDF' })).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Salin VA' }));
    });
    expect(writeText).toHaveBeenCalledWith('7001412345678');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cek status pembayaran' }));
    });

    const invoiceLink = await screen.findByRole('link', { name: 'Unduh Invoice PDF' });
    expect(invoiceLink.getAttribute('href')).toBe('/api/orders/PLX-20261129-112233/invoice');
    expect(screen.getByTestId('order-status-badge').textContent).toBe('Dibayar');
  });
  it('shows the courier status with a copyable waybill and a J&T link once shipped', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    const base = makeOrder();
    render(
      <NextIntlClientProvider locale="id" messages={messages}>
        <OrderPaymentView
          initialOrder={makeOrder({
            status: 'shipped',
            paidAt: '2026-11-29T06:00:00.000Z',
            ...(base.shipment
              ? {
                  shipment: {
                    ...base.shipment,
                    awbNumber: 'JP1234567890',
                    trackingStatus: 'Paket dalam perjalanan',
                  },
                }
              : {}),
          })}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('Status kurir terakhir')).toBeInTheDocument();
    expect(screen.getByText('Paket dalam perjalanan')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Lacak di situs J&T/ });
    expect(link).toHaveAttribute('href', 'https://jet.co.id/track');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Salin resi' }));
    });
    expect(writeText).toHaveBeenCalledWith('JP1234567890');
    expect(screen.getByText('Resi tersalin')).toBeInTheDocument();
  });

  it('hides the courier block while there is no waybill', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    render(
      <NextIntlClientProvider locale="id" messages={messages}>
        <OrderPaymentView
          initialOrder={makeOrder({ status: 'packed', paidAt: '2026-11-29T06:00:00.000Z' })}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Salin resi' })).toBeNull();
    expect(screen.queryByText('Status kurir terakhir')).toBeNull();
  });
});
