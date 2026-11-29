import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/id.json' with { type: 'json' };
import { ReviewBoard, type ReviewBoardProps } from './review-board.tsx';

const refresh = vi.fn();
vi.mock('@/i18n/navigation.ts', () => ({ useRouter: () => ({ refresh }) }));

const ID = '00000000-0000-7000-8000-0000000000aa';
const reviews: ReviewBoardProps['reviews'] = {
  pending: [
    {
      assessmentId: ID,
      fileName: 'besar.stl',
      format: 'stl',
      sizeBytes: 5000,
      fileAvailable: true,
      dimsMm: [300, 120, 80],
      volumeCm3: 210.5,
      materialCode: 'PLA',
      nozzleMm: 0.4,
      scaleFactor: 1,
      issues: [{ code: 'fits_printer', status: 'MANUAL_REVIEW', message: 'Tidak muat di P1S' }],
      requests: 1,
      quantity: 2,
      requestedAt: '2026-11-29T03:00:00.000Z',
      customer: { name: 'Budi', email: 'budi@example.test' },
    },
  ],
  recent: [
    {
      assessmentId: 'r1',
      status: 'REJECT',
      fileName: 'senjata.stl',
      materialCode: 'PLA',
      overridePriceIdr: null,
      rejectionReason: 'Barang terlarang',
      reviewedAt: '2026-11-28T03:00:00.000Z',
      reviewerName: 'Saf',
    },
  ],
};

function renderBoard(props: Partial<ReviewBoardProps> = {}) {
  render(
    <NextIntlClientProvider locale="id" messages={messages} timeZone="Asia/Jakarta">
      <ReviewBoard reviews={reviews} canDecide {...props} />
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  refresh.mockReset();
});

describe('ReviewBoard', () => {
  it('shows the failed checks, size, customer and a model download for each pending file', () => {
    renderBoard();
    expect(screen.getByText('Tidak muat di P1S')).toBeInTheDocument();
    expect(screen.getByText('300 × 120 × 80 mm')).toBeInTheDocument();
    expect(screen.getByText('Budi · budi@example.test')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Model asli' })).toHaveAttribute(
      'href',
      `/api/admin/reviews/${ID}/model`,
    );
    expect(screen.getByText('Barang terlarang')).toBeInTheDocument();
  });

  it('approves with a unit price and a per-unit estimate', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    renderBoard();
    fireEvent.click(screen.getByRole('button', { name: 'Setujui & beri harga' }));
    fireEvent.change(screen.getByLabelText('Harga per unit'), { target: { value: '85000' } });
    fireEvent.change(screen.getByLabelText('Estimasi berat per unit'), { target: { value: '80,5' } });
    fireEvent.change(screen.getByLabelText('Jam'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Menit'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Setujui & kirim email' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy.mock.calls[0]?.[0]).toBe(`/api/admin/reviews/${ID}/approve`);
    expect(JSON.parse(String(spy.mock.calls[0]?.[1]?.body))).toEqual({
      unitPriceIdr: 85_000,
      weightG: 80.5,
      timeSeconds: 14_400,
    });
  });

  it('rejects with a reason and shows a refused decision', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ reason: 'not_reviewable' }), { status: 409 }),
    );
    renderBoard();
    fireEvent.click(screen.getByRole('button', { name: 'Tolak' }));
    fireEvent.change(screen.getByLabelText('Alasan penolakan'), { target: { value: 'Dinding tipis' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tolak & kirim email' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('tidak lagi menunggu review');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('lets read-only roles look but not decide', () => {
    renderBoard({ canDecide: false });
    expect(screen.queryByRole('button', { name: 'Setujui & beri harga' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tolak' })).toBeNull();
  });
});
