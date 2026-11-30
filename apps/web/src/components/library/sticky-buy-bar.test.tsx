import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import { StickyBuyBar, type StickyBuyBarProps } from './sticky-buy-bar.tsx';

function bar(props: Partial<StickyBuyBarProps> = {}) {
  return (
    <NextIntlClientProvider locale="id" messages={id}>
      <StickyBuyBar
        priceLabel="Rp 38.500"
        onAdd={() => undefined}
        loading={false}
        disabled={false}
        visible
        {...props}
      />
    </NextIntlClientProvider>
  );
}

describe('StickyBuyBar', () => {
  it('is inert and hidden from assistive tech while not visible', () => {
    render(bar({ visible: false }));
    const root = screen.getByTestId('sticky-buy-bar');
    expect(root.hasAttribute('inert')).toBe(true);
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Tambah ke keranjang' })).toBeNull();
  });

  it('is phone only and pinned to the bottom with safe-area padding', () => {
    render(bar());
    const root = screen.getByTestId('sticky-buy-bar');
    expect(root.className).toContain('lg:hidden');
    expect(root.className).toContain('fixed');
    expect(root.className).toContain('inset-x-0');
    expect(root.className).toContain('bottom-0');
    expect(root.className).toContain('pb-[calc(12px+env(safe-area-inset-bottom,0px))]');
  });

  it('shows the price in mono and calls onAdd from the primary button', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(bar({ onAdd }));
    const root = screen.getByTestId('sticky-buy-bar');
    expect(root.hasAttribute('inert')).toBe(false);
    expect(root.getAttribute('aria-hidden')).toBeNull();
    const price = screen.getByText('Rp 38.500');
    expect(price.className).toContain('font-mono');
    const button = screen.getByRole('button', { name: 'Tambah ke keranjang' });
    expect(button.className).toContain('bg-racing');
    await user.click(button);
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it('disables the button when disabled and swallows clicks while loading', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    const { rerender } = render(bar({ onAdd, disabled: true }));
    expect(screen.getByRole('button', { name: 'Tambah ke keranjang' }).hasAttribute('disabled')).toBe(true);
    rerender(bar({ onAdd, loading: true }));
    await user.click(screen.getByRole('button', { name: 'Menambahkan...' }));
    expect(onAdd).not.toHaveBeenCalled();
  });
});
