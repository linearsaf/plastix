import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/id.json' with { type: 'json' };
import { ConfirmDeletion } from './confirm-deletion.tsx';
import { DataControls } from './data-controls.tsx';

vi.mock('@/i18n/navigation.ts', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

const wrap = (ui: ReactNode) =>
  render(
    <NextIntlClientProvider locale="id" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('DataControls', () => {
  it('explains and disables deletion while an order is open', () => {
    wrap(<DataControls hasOpenOrders />);
    expect(screen.getByText(/Masih ada pesanan yang berjalan/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hapus semua file model/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Hapus akun/ })).toBeDisabled();
  });

  it('asks before deleting files and reports that it started', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"files":2}', { status: 200 }));
    wrap(<DataControls hasOpenOrders={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Hapus semua file model/ }));
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Hapus file' }));
    expect(await screen.findByRole('status')).toHaveTextContent('File sedang dihapus');
    expect(spy.mock.calls[0]?.[0]).toBe('/api/account/files');
  });

  it('requests the emailed confirmation for account deletion', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
    wrap(<DataControls hasOpenOrders={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Hapus akun/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Kirim tautan konfirmasi' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Tautan konfirmasi sudah dikirim');
    expect(spy.mock.calls[0]?.[0]).toBe('/api/account/delete-request');
    expect(JSON.parse(String(spy.mock.calls[0]?.[1]?.body))).toEqual({ locale: 'id' });
  });
});

describe('ConfirmDeletion', () => {
  it('deletes only when the button is pressed and explains an expired link', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ reason: 'expired_token' }), { status: 410 }));
    wrap(<ConfirmDeletion token="abc_def-123" />);
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Hapus akun saya permanen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('kedaluwarsa');
    expect(JSON.parse(String(spy.mock.calls[0]?.[1]?.body))).toEqual({ token: 'abc_def-123', locale: 'id' });
  });

  it('confirms the deletion', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
    wrap(<ConfirmDeletion token="abc_def-123" />);
    fireEvent.click(screen.getByRole('button', { name: 'Hapus akun saya permanen' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Akun kamu sudah dihapus'));
  });
});
