import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/id.json' with { type: 'json' };
import { ReorderButton } from './reorder-button.tsx';

vi.mock('@/i18n/navigation.ts', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

const renderButton = () =>
  render(
    <NextIntlClientProvider locale="id" messages={messages}>
      <ReorderButton orderNumber="PLX-20261129-ABC123" />
    </NextIntlClientProvider>,
  );

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ReorderButton', () => {
  it('puts the order back in the cart and lists what was skipped and why', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ added: 1, skipped: [{ title: 'Bracket', reason: 'file_deleted' }] }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ itemCount: 3 }), { status: 200 }));
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: /Pesan lagi/ }));
    expect(await screen.findByText('1 item masuk keranjang.')).toBeInTheDocument();
    expect(screen.getByText('Bracket: file sudah dihapus')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buka keranjang' })).toHaveAttribute('href', '/keranjang');
    expect(spy.mock.calls[0]?.[0]).toBe('/api/orders/PLX-20261129-ABC123/reorder');
  });

  it('explains a refusal', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ reason: 'not_reorderable' }), { status: 409 }),
    );
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: /Pesan lagi/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('sudah selesai');
  });
});
