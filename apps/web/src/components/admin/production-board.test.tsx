import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/id.json' with { type: 'json' };
import { ProductionBoard, type ProductionBoardProps } from './production-board.tsx';

const refresh = vi.fn();
vi.mock('@/i18n/navigation.ts', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="#order">{children}</a>,
  useRouter: () => ({ refresh }),
}));

type Queue = ProductionBoardProps['queue'];
type Job = Queue['printing'][number];

const job = (over: Partial<Job>): Job =>
  ({
    jobId: '00000000-0000-7000-8000-000000000001',
    status: 'QUEUED',
    attemptNumber: 1,
    priorityDueAt: '2026-12-02T00:00:00.000Z',
    startedAt: null,
    orderNumber: 'PLX-20261129-ABC123',
    orderStatus: 'queued',
    itemTitle: 'Bracket',
    itemType: 'UPLOAD_PRINT',
    quantity: 2,
    presetName: 'Standar',
    materialCode: 'PLA',
    nozzleMm: 0.4,
    slots: [{ slot: 1, filamentId: 'f1', colorName: 'Hijau', colorHex: 'green' }],
    estWeightG: 50,
    estTimeSeconds: 7200,
    reslicedOnPc: false,
    pcEstWeightG: null,
    pcEstTimeSeconds: null,
    notes: null,
    gcodeParts: [0, 1],
    hasModel: true,
    ...over,
  }) as Job;

const queued = job({});
const printing = job({
  jobId: '00000000-0000-7000-8000-000000000002',
  status: 'PRINTING',
  itemTitle: 'Stand',
});
const queue: Queue = {
  printing: [printing],
  groups: [{ key: '0.4|PLA|f1', nozzleMm: 0.4, materialCode: 'PLA', filamentIds: ['f1'], jobs: [queued] }],
};

function renderBoard(props: Partial<ProductionBoardProps> = {}) {
  render(
    <NextIntlClientProvider locale="id" messages={messages} timeZone="Asia/Jakarta">
      <ProductionBoard queue={queue} canUpdate {...props} />
    </NextIntlClientProvider>,
  );
}

const ok = () =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  refresh.mockReset();
});

const card = (title: string) => {
  const el = screen.getByText(title).closest('li');
  if (!el) throw new Error(`card ${title} missing`);
  return within(el);
};

describe('ProductionBoard', () => {
  it('shows printing jobs and the nozzle × material group with download links per plate', () => {
    renderBoard();
    expect(screen.getByRole('heading', { name: 'Sedang dicetak (1)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'PLA · nozzle 0,4 mm' })).toBeInTheDocument();
    const c = card('Bracket');
    expect(c.getByRole('link', { name: 'Plat 2' })).toHaveAttribute(
      'href',
      `/api/admin/production/${queued.jobId}/files/gcode?part=1`,
    );
    expect(c.getByRole('link', { name: 'Model asli' })).toHaveAttribute(
      'href',
      `/api/admin/production/${queued.jobId}/files/model`,
    );
  });

  it('starts a queued job with the Bambu Studio PC estimate when re-sliced', async () => {
    const spy = ok();
    renderBoard();
    fireEvent.click(card('Bracket').getByRole('button', { name: /Mulai cetak/ }));
    fireEvent.click(screen.getByLabelText(/slice ulang/));
    fireEvent.change(screen.getByLabelText('Estimasi berat dari Bambu Studio'), {
      target: { value: '51,5' },
    });
    fireEvent.change(screen.getByLabelText('Jam'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Menit'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Catat mulai cetak' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy.mock.calls[0]?.[0]).toBe(`/api/admin/production/${queued.jobId}/start`);
    expect(JSON.parse(String(spy.mock.calls[0]?.[1]?.body))).toEqual({
      reslicedOnPc: true,
      pcEstWeightG: 51.5,
      pcEstTimeSeconds: 7380,
    });
  });

  it('records the measured weight and time when a print finishes', async () => {
    const spy = ok();
    renderBoard();
    fireEvent.click(card('Stand').getByRole('button', { name: 'Selesai' }));
    fireEvent.change(screen.getByLabelText('Berat aktual'), { target: { value: '52' } });
    fireEvent.change(screen.getByLabelText('Jam'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Menit'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan & potong stok' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy.mock.calls[0]?.[0]).toBe(`/api/admin/production/${printing.jobId}/complete`);
    expect(JSON.parse(String(spy.mock.calls[0]?.[1]?.body))).toEqual({
      actualWeightG: 52,
      actualTimeSeconds: 7500,
    });
  });

  it('shows the server reason when an action is refused', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ reason: 'job_not_printing' }), { status: 409 }),
    );
    renderBoard();
    fireEvent.click(card('Stand').getByRole('button', { name: 'Gagal' }));
    fireEvent.change(screen.getByLabelText('Penyebab'), { target: { value: 'Warping' } });
    fireEvent.click(screen.getByRole('button', { name: 'Catat gagal & antre ulang' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('tidak sedang dicetak');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('hides actions from roles that may only read', () => {
    renderBoard({ canUpdate: false });
    expect(screen.queryByRole('button', { name: /Mulai cetak/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Selesai' })).toBeNull();
  });

  it('says so when the queue is empty', () => {
    renderBoard({ queue: { printing: [], groups: [] } });
    expect(screen.getByText(/Antrean kosong/)).toBeInTheDocument();
  });

  describe('purged G-code', () => {
    const purged = job({
      jobId: '00000000-0000-7000-8000-000000000003',
      itemTitle: 'Purged',
      gcodeParts: [],
      gcodePurged: true,
    });
    const purgedQueue = (over: Partial<Job> = {}): Queue => ({
      printing: [],
      groups: [
        {
          key: '0.4|PLA|f1',
          nozzleMm: 0.4,
          materialCode: 'PLA',
          filamentIds: ['f1'],
          jobs: [{ ...purged, ...over }],
        },
      ],
    });

    it('swaps the G-code download for a note and a Slice ulang button', () => {
      renderBoard({ queue: purgedQueue() });
      const c = card('Purged');
      expect(c.getByText('G-code sudah dihapus setelah masa simpan.')).toBeInTheDocument();
      expect(c.getByRole('button', { name: 'Slice ulang' })).toBeEnabled();
      expect(c.queryByRole('link', { name: 'G-code 3MF' })).toBeNull();
      expect(c.queryByText(/Tidak ada file server/)).toBeNull();
    });

    it('queues the re-slice, polls until done and refreshes the board', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const sliceJobId = `slice-${'a'.repeat(40)}`;
      const spy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(new Response(JSON.stringify({ sliceJobId }), { status: 202 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ state: 'pending' }), { status: 200 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ state: 'done' }), { status: 200 }));
      renderBoard({ queue: purgedQueue() });
      fireEvent.click(card('Purged').getByRole('button', { name: 'Slice ulang' }));
      expect(await screen.findByText(/Mengiris ulang/)).toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(2000);
      await vi.advanceTimersByTimeAsync(2000);
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(spy.mock.calls[0]?.[0]).toBe(`/api/admin/production/${purged.jobId}/reslice`);
      expect(spy.mock.calls[0]?.[1]?.method).toBe('POST');
      expect(spy.mock.calls[2]?.[0]).toBe(
        `/api/admin/production/${purged.jobId}/reslice?sliceJobId=${sliceJobId}`,
      );
      vi.useRealTimers();
    });

    it('says so when the re-slice is refused or fails', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ reason: 'model_deleted' }), { status: 410 }),
      );
      renderBoard({ queue: purgedQueue() });
      fireEvent.click(card('Purged').getByRole('button', { name: 'Slice ulang' }));
      expect(await screen.findByText(/Slice ulang gagal/)).toBeInTheDocument();
      expect(refresh).not.toHaveBeenCalled();
    });

    it('disables the button with a reason when the original model is gone', () => {
      renderBoard({ queue: purgedQueue({ hasModel: false }) });
      const c = card('Purged');
      expect(c.getByRole('button', { name: 'Slice ulang' })).toBeDisabled();
      expect(c.getByText('Model asli sudah dihapus, tidak bisa diiris ulang.')).toBeInTheDocument();
    });

    it('offers no button to roles that may only read', () => {
      renderBoard({ queue: purgedQueue(), canUpdate: false });
      expect(screen.queryByRole('button', { name: 'Slice ulang' })).toBeNull();
      expect(card('Purged').getByText(/G-code sudah dihapus/)).toBeInTheDocument();
    });
  });
});
