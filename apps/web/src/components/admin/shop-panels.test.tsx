import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/id.json' with { type: 'json' };
import { MaterialsPanel, type MaterialsPanelProps } from './materials-panel.tsx';
import { PricingPanel, type PricingPanelProps } from './pricing-panel.tsx';
import { PrintersPanel } from './printers-panel.tsx';

const refresh = vi.fn();
vi.mock('@/i18n/navigation.ts', () => ({ useRouter: () => ({ refresh }) }));

const wrap = (ui: ReactNode) =>
  render(
    <NextIntlClientProvider locale="id" messages={messages} timeZone="Asia/Jakarta">
      {ui}
    </NextIntlClientProvider>,
  );

const ok = () => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
const bodyOf = (spy: ReturnType<typeof ok>, i = 0) => JSON.parse(String(spy.mock.calls[i]?.[1]?.body));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  refresh.mockReset();
});

const filament = {
  id: 'f1',
  materialId: 'm1',
  slug: 'pla-merah',
  brand: 'Bambu Lab',
  colorName: 'Merah',
  colorHex: 'red',
  finish: 'matte',
  translucent: false,
  pricePerKgIdr: 250_000,
  densityGCm3: 1.24,
  stockGrams: 300,
  reservedGrams: 150,
  minThresholdGrams: 200,
  filamentProfileKey: null,
  isActive: true,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  availableGrams: 150,
  critical: true,
};
const materials = [
  {
    id: 'm1',
    code: 'PLA',
    name: 'PLA',
    description: '',
    requiresEnclosure: false,
    supportsMultiColor: true,
    operationalNotes: null,
    isActive: true,
    sortOrder: 1,
    createdAt: '2026-11-01T00:00:00.000Z',
    filaments: [filament],
  },
] as unknown as MaterialsPanelProps['materials'];

describe('MaterialsPanel', () => {
  it('flags low stock and books a spool out with a negative delta', async () => {
    const spy = ok();
    wrap(<MaterialsPanel materials={materials} canEdit={false} />);
    expect(screen.getByText('stok kritis')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Warna baru/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stok' }));
    fireEvent.click(screen.getByLabelText('Kurangi'));
    fireEvent.change(screen.getByLabelText('Jumlah'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('Alasan'), { target: { value: 'Koreksi timbang' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan stok' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy.mock.calls[0]?.[0]).toBe('/api/admin/filaments/f1/stock');
    expect(bodyOf(spy)).toEqual({ deltaGrams: -40, reason: 'Koreksi timbang' });
  });

  it('lets the owner edit a colour price', async () => {
    const spy = ok();
    wrap(<MaterialsPanel materials={materials} canEdit />);
    fireEvent.click(screen.getByRole('button', { name: 'Ubah Merah' }));
    fireEvent.change(screen.getByLabelText('Harga per kg'), { target: { value: '275000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan warna' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy.mock.calls[0]?.[1]?.method).toBe('PATCH');
    expect(bodyOf(spy)).toMatchObject({ colorName: 'Merah', pricePerKgIdr: 275_000, minThresholdGrams: 200 });
  });
});

const current = {
  id: 'p1',
  wasteAndRiskPct: 0.1,
  paymentFeeReservePct: 0.02,
  machineRatePerHourIdr: 15_000,
  postProcessingPerUnitIdr: 2_000,
  setupFeePerLineIdr: 3_000,
  minLinePriceIdr: 15_000,
  roundingStepIdr: 100,
  quoteValidityDays: 7,
  packagingWeightG: 100,
  packagingPaddingMm: 20,
  isConfigured: false,
  effectiveFrom: '2026-11-01T00:00:00.000Z',
  createdBy: null,
};
const pricingProps = {
  pricing: { current, history: [{ ...current, createdByName: 'Saf' }] },
  settings: {
    id: 1,
    printHoursPerDay: 12,
    workDays: [1, 2, 3, 4, 5, 6],
    holidays: [],
    dailyOrderCap: null,
    softLaunch: true,
    checkoutAllowlist: ['saf@taktils.com'],
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  canEditPricing: true,
  canEditSettings: true,
} as unknown as PricingPanelProps;

describe('PricingPanel', () => {
  it('warns while prices are provisional and sends percentages as fractions', async () => {
    const spy = ok();
    wrap(<PricingPanel {...pricingProps} />);
    expect(screen.getByText(/belum ditinjau/)).toBeInTheDocument();
    expect(screen.getByLabelText('Cadangan sisa & gagal cetak')).toHaveValue('10');
    fireEvent.change(screen.getByLabelText('Cadangan sisa & gagal cetak'), { target: { value: '12,5' } });
    fireEvent.click(screen.getByLabelText(/siap dipakai/));
    fireEvent.click(screen.getByRole('button', { name: 'Simpan sebagai versi baru' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy.mock.calls[0]?.[0]).toBe('/api/admin/pricing');
    expect(bodyOf(spy)).toMatchObject({
      wasteAndRiskPct: 0.125,
      paymentFeeReservePct: 0.02,
      isConfigured: true,
    });
  });

  it('saves work days, an empty cap as none, and the allowlist one email per line', async () => {
    const spy = ok();
    wrap(<PricingPanel {...pricingProps} />);
    fireEvent.click(screen.getByLabelText('Sab'));
    fireEvent.change(screen.getByLabelText(/Allowlist checkout/), {
      target: { value: 'saf@taktils.com\nteman@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan pengaturan' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy.mock.calls[0]?.[1]?.method).toBe('PATCH');
    expect(bodyOf(spy)).toMatchObject({
      workDays: [1, 2, 3, 4, 5],
      dailyOrderCap: null,
      softLaunch: true,
      checkoutAllowlist: ['saf@taktils.com', 'teman@example.test'],
    });
  });

  it('is read-only without the pricing permission', () => {
    wrap(<PricingPanel {...pricingProps} canEditPricing={false} canEditSettings={false} />);
    expect(screen.queryByRole('button', { name: 'Simpan sebagai versi baru' })).toBeNull();
    expect(screen.getByLabelText('Tarif mesin per jam')).toBeDisabled();
  });
});

describe('PrintersPanel', () => {
  it('locks the customer nozzle and toggles the others', async () => {
    const spy = ok();
    const printers = [
      {
        id: 'p1',
        name: 'Bambu Lab P1S #1',
        model: 'P1S',
        buildXMm: 256,
        buildYMm: 256,
        buildZMm: 256,
        safetyMarginMm: 6,
        hasEnclosure: true,
        status: 'ACTIVE',
        timeCorrectionFactor: 1,
        nozzles: [
          { id: 'n2', diameterMm: 0.2, isActive: false },
          { id: 'n4', diameterMm: 0.4, isActive: true },
        ],
      },
    ] as unknown as Parameters<typeof PrintersPanel>[0]['printers'];
    wrap(<PrintersPanel printers={printers} />);
    const nozzles = within(screen.getByRole('group', { name: 'Profil nozzle' }));
    expect(nozzles.getByRole('switch', { name: /0,4 mm/ })).toBeDisabled();
    fireEvent.click(nozzles.getByRole('switch', { name: /0,2 mm/ }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy.mock.calls[0]?.[0]).toBe('/api/admin/nozzles/n2');
    expect(bodyOf(spy)).toEqual({ isActive: true });
  });
});
