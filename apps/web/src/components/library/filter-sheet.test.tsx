import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import { FilterSheet } from './filter-sheet.tsx';

function renderSheet(props: Partial<Parameters<typeof FilterSheet>[0]> = {}) {
  const onClose = vi.fn();
  const utils = render(
    <NextIntlClientProvider locale="id" messages={id}>
      <FilterSheet open onClose={onClose} resultCount={3} onReset={vi.fn()} {...props}>
        <p>isi filter</p>
      </FilterSheet>
    </NextIntlClientProvider>,
  );
  const dialog = document.querySelector('dialog') as HTMLDialogElement;
  return { ...utils, dialog, onClose };
}

describe('FilterSheet', () => {
  it('is a modal dialog with closedby=any, squircle top corners and a viewport-relative height cap', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    const { dialog } = renderSheet();

    expect(showModal).toHaveBeenCalled();
    expect(dialog.getAttribute('closedby')).toBe('any');
    // The JS squircle fallback clips all four corners; the sheet keeps its bottom edge flush instead.
    expect(dialog.hasAttribute('data-squircle')).toBe(false);
    expect(dialog.className).toContain('sq-dialog');
    expect(dialog.className).toContain('rounded-b-none');
    expect(dialog.className).toContain('max-h-[85dvh]');
    expect(dialog.className).toContain('sheet-enter');
    showModal.mockRestore();
  });

  it('clears a landscape notch: the full-width sheet pads by the side safe-area insets', () => {
    const { dialog } = renderSheet();
    expect(dialog.className).toContain('pl-[env(safe-area-inset-left,0px)]');
    expect(dialog.className).toContain('pr-[env(safe-area-inset-right,0px)]');
    expect(dialog.className).not.toMatch(/(^|\s)p-0(\s|$)/);
  });

  it('calls onClose when the backdrop (the dialog element itself) is clicked, not its content', async () => {
    const user = userEvent.setup();
    const { dialog, onClose } = renderSheet();

    await user.click(screen.getByText('isi filter'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes natively (Esc / back gesture) through the close event', () => {
    const { dialog, onClose } = renderSheet();
    fireEvent(dialog, new Event('close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('has a sticky header with a 44px close button and a sticky footer with count and reset', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    const { onClose } = renderSheet({ onReset });

    const header = screen.getByTestId('filter-sheet-header');
    expect(header.className).toContain('sticky');
    expect(screen.getByRole('heading', { name: 'Filter' })).toBeTruthy();
    const close = screen.getByRole('button', { name: 'Tutup filter' });
    expect(close.className).toContain('size-11');

    const footer = screen.getByTestId('filter-sheet-footer');
    expect(footer.className).toContain('sticky');
    const show = screen.getByRole('button', { name: 'Tampilkan 3 model' });
    expect(show.className).toContain('min-h-11');
    await user.click(show);
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Hapus' }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('scrolls its body without chaining to the page and pads for the home indicator', () => {
    renderSheet();
    const body = screen.getByTestId('filter-sheet-body');
    expect(body.className).toContain('overflow-y-auto');
    expect(body.className).toContain('overscroll-contain');
    expect(screen.getByTestId('filter-sheet-footer').className).toContain('env(safe-area-inset-bottom)');
  });

  it('omits the reset button when nothing can be reset', () => {
    const { container } = renderSheet({ onReset: undefined });
    expect(container.ownerDocument.body.textContent).not.toContain('Hapus');
  });
});
