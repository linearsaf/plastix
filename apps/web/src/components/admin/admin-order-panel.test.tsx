import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/id.json' with { type: 'json' };
import { AdminOrderPanel, type AdminOrderPanelProps } from './admin-order-panel.tsx';

const refresh = vi.fn();
vi.mock('@/i18n/navigation.ts', () => ({
  Link: ({ children, href }: { children: ReactNode; href: unknown }) => (
    <a href={typeof href === 'string' ? href : '#'}>{children}</a>
  ),
  useRouter: () => ({ refresh }),
}));

type Detail = AdminOrderPanelProps['detail'];

function detail(status: string, overrides: Partial<Record<string, unknown>> = {}): Detail {
  return {
    order: {
      id: 'o1',
      orderNumber: 'PLX-20261129-ABC123',
      status,
      totalIdr: 100_000,
      shippingCostIdr: 10_000,
      createdAt: '2026-11-29T03:00:00.000Z',
      paidAt: '2026-11-29T03:10:00.000Z',
      estimatedCompletionAt: null,
    },
    customer: { name: 'Budi', email: 'budi@example.test' },
    items: [
      {
        id: 'i1',
        title: 'Bracket',
        itemType: 'UPLOAD_PRINT',
        quantity: 2,
        presetName: 'Standar',
        isPriceOverridden: false,
        lockedLineTotalIdr: 60_000,
        estimatedWeightG: 50,
        estimatedTimeSeconds: 7200,
        slots: [
          { slot: 1, filamentId: 'f1', filament: { colorName: 'Hijau', colorHex: 'green', brand: 'Bambu' } },
          { slot: 2, filamentId: 'f2', filament: { colorName: 'Merah', colorHex: 'red', brand: 'Bambu' } },
        ],
      },
    ],
    payment: { paymentMethod: 'SP', status: 'PAID' },
    shipment: { serviceCode: 'EZ', awbNumber: null },
    jobs: [],
    refunds: [],
    refundedIdr: 0,
    refundableIdr: 100_000,
    paidAfterCancel: false,
    manualSteps: [],
    history: [{ id: 'a1', action: 'order.paid', actorId: null, payload: {}, at: '2026-11-29T03:10:00.000Z' }],
    ...overrides,
  } as unknown as Detail;
}

function renderPanel(props: Partial<AdminOrderPanelProps> & { detail: Detail }) {
  render(
    <NextIntlClientProvider locale="id" messages={messages} timeZone="Asia/Jakarta">
      <AdminOrderPanel canUpdate canRefund={false} {...props} />
    </NextIntlClientProvider>,
  );
}

const fetchMock = (status = 200, body: unknown = { status: 'shipped' }) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  refresh.mockReset();
});

describe('AdminOrderPanel', () => {
  it('ships a packed order with the J&T receipt and refreshes the page', async () => {
    const spy = fetchMock();
    renderPanel({ detail: detail('packed', { manualSteps: ['ship'] }) });
    fireEvent.change(screen.getByLabelText('Nomor resi J&T'), { target: { value: 'jp1234567890' } });
    fireEvent.click(screen.getByRole('button', { name: /Tandai dikirim/ }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = spy.mock.calls[0] ?? [];
    expect(url).toBe('/api/admin/orders/PLX-20261129-ABC123/steps');
    expect(JSON.parse(String(init?.body))).toEqual({ step: 'ship', awb: 'jp1234567890' });
  });

  it('shows why a step failed instead of refreshing', async () => {
    fetchMock(409, { reason: 'step_not_allowed' });
    renderPanel({ detail: detail('qc', { manualSteps: ['qc_pass'] }) });
    fireEvent.click(screen.getByRole('button', { name: /Lolos QC/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Status pesanan sudah berubah');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('sends queued orders to the production queue and hides paid cancellation from operators', () => {
    renderPanel({ detail: detail('queued', { manualSteps: ['cancel'] }) });
    expect(screen.getByRole('link', { name: 'Buka antrean produksi' })).toHaveAttribute(
      'href',
      '/admin/production',
    );
    expect(screen.queryByRole('button', { name: 'Batalkan pesanan' })).toBeNull();
  });

  it('lets the owner cancel a paid order with a reason', async () => {
    const spy = fetchMock(200, { refundRequired: true });
    renderPanel({ detail: detail('queued', { manualSteps: ['cancel'] }), canRefund: true });
    fireEvent.click(screen.getByRole('button', { name: 'Batalkan pesanan' }));
    fireEvent.change(screen.getByLabelText('Alasan (dikirim ke pelanggan)'), {
      target: { value: 'Stok habis' },
    });
    const confirm = screen.getAllByRole('button', { name: 'Batalkan pesanan' }).at(-1);
    if (!confirm) throw new Error('confirm button missing');
    fireEvent.click(confirm);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy.mock.calls[0]?.[0]).toBe('/api/admin/orders/PLX-20261129-ABC123/cancel');
    expect(JSON.parse(String(spy.mock.calls[0]?.[1]?.body))).toEqual({ reason: 'Stok habis' });
  });

  it('lists AMS slots with their colour names and labels the history', () => {
    renderPanel({ detail: detail('queued') });
    expect(screen.getByText('1 · Hijau')).toBeInTheDocument();
    expect(screen.getByText('2 · Merah')).toBeInTheDocument();
    expect(screen.getByText('Pembayaran diterima')).toBeInTheDocument();
  });

  it('warns when a payment arrived after cancellation', () => {
    renderPanel({ detail: detail('cancelled', { paidAfterCancel: true }) });
    expect(screen.getByRole('alert')).toHaveTextContent('Pembayaran masuk setelah pesanan dibatalkan');
  });

  it('labels the worker auto-completion in the history instead of the raw action', () => {
    renderPanel({
      detail: detail('completed', {
        shipment: { serviceCode: 'EZ', awbNumber: 'JP1234567890', trackingHistory: [] },
        history: [
          {
            id: 'a2',
            action: 'order.auto_completed',
            actorId: null,
            payload: { to: 'completed' },
            at: '2026-12-06T03:00:00.000Z',
          },
        ],
      }),
    });
    expect(screen.getByText('Selesai otomatis (kurir: terkirim)')).toBeInTheDocument();
    expect(screen.queryByText('order.auto_completed')).toBeNull();
  });

  describe('J&T tracking', () => {
    const shippedDetail = (shipment: Record<string, unknown> = {}) =>
      detail('shipped', {
        manualSteps: ['complete'],
        shipment: {
          serviceCode: 'EZ',
          awbNumber: 'JP1234567890',
          trackingStatus: 'Paket dalam perjalanan',
          trackingCheckedAt: '2026-12-05T08:00:00.000Z',
          trackingStale: false,
          trackingHistory: [
            { at: '2026-12-04 09:00:00', description: 'Paket diterima di gudang', city: 'SURABAYA' },
            { at: '2026-12-05 07:30:00', description: 'Paket dalam perjalanan', city: 'JAKARTA' },
          ],
          ...shipment,
        },
      });

    it('shows the last courier status, events newest first and when it was last checked', () => {
      renderPanel({ detail: shippedDetail() });
      const section = screen.getByRole('region', { name: 'Pelacakan J&T' });
      expect(section).toHaveTextContent('Status kurir terakhir');
      expect(section).toHaveTextContent(/Dicek terakhir/);
      const events = screen.getAllByTestId('tracking-event');
      expect(events[0]).toHaveTextContent('Paket dalam perjalanan');
      expect(events[1]).toHaveTextContent('Paket diterima di gudang');
      expect(screen.queryByText('Resi macet')).toBeNull();
    });

    it('queues a check, says so, and reloads the data after 3 seconds', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const spy = fetchMock(202, { queued: true });
      renderPanel({ detail: shippedDetail() });
      fireEvent.click(screen.getByRole('button', { name: 'Perbarui' }));
      expect(await screen.findByText(/Permintaan cek dikirim/)).toBeInTheDocument();
      expect(spy.mock.calls[0]?.[0]).toBe('/api/admin/orders/PLX-20261129-ABC123/tracking');
      expect(spy.mock.calls[0]?.[1]?.method).toBe('POST');
      expect(refresh).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(3000);
      expect(refresh).toHaveBeenCalledTimes(1);
      vi.useRealTimers();
    });

    it('explains a throttled click instead of queueing', async () => {
      fetchMock(429, { reason: 'tracking_throttled' });
      renderPanel({ detail: shippedDetail() });
      fireEvent.click(screen.getByRole('button', { name: 'Perbarui' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Coba lagi dalam 10 menit');
      expect(refresh).not.toHaveBeenCalled();
    });

    it('keeps the courier timeline read-only once the order is completed', () => {
      const shipped = shippedDetail({ trackingStale: true });
      renderPanel({
        detail: { ...shipped, order: { ...shipped.order, status: 'completed' }, manualSteps: [] },
      });
      const section = screen.getByRole('region', { name: 'Pelacakan J&T' });
      expect(section).toHaveTextContent('Status kurir terakhir');
      expect(section).toHaveTextContent(/Dicek terakhir/);
      expect(screen.getAllByTestId('tracking-event')).toHaveLength(2);
      expect(screen.queryByRole('button', { name: 'Perbarui' })).toBeNull();
      expect(screen.queryByText('Resi macet')).toBeNull();
      cleanup();
      const empty = shippedDetail({ trackingHistory: [] });
      renderPanel({ detail: { ...empty, order: { ...empty.order, status: 'completed' } } });
      expect(screen.queryByRole('region', { name: 'Pelacakan J&T' })).toBeNull();
    });

    it('flags a stuck parcel with a badge and has no refresh button before shipping', () => {
      renderPanel({ detail: shippedDetail({ trackingStale: true }) });
      expect(screen.getByText('Resi macet')).toHaveClass('sq-badge');
      cleanup();
      renderPanel({ detail: detail('packed', { manualSteps: ['ship'] }) });
      expect(screen.queryByRole('button', { name: 'Perbarui' })).toBeNull();
    });
  });
});
