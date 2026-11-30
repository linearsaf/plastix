import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { PathDoors } from './path-doors.tsx';

vi.mock('@/i18n/navigation.ts', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={String(href)} {...rest}>
      {children}
    </a>
  ),
}));

function renderDoors(onUpload = vi.fn(), locale: 'id' | 'en' = 'id') {
  const view = render(
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      <div>
        <PathDoors onUpload={onUpload} />
        <section aria-label="stage" />
      </div>
    </NextIntlClientProvider>,
  );
  return { ...view, onUpload };
}

describe('PathDoors', () => {
  it('offers the upload door and the library door, each at least 44 px tall', () => {
    renderDoors();

    const upload = screen.getByRole('button', { name: 'Punya file? Unggah' });
    const library = screen.getByRole('link', { name: 'Belum punya? Buka library' });

    expect(upload.className).toContain('min-h-11');
    expect(library.className).toContain('min-h-11');
  });

  it('links the library door to /library', () => {
    renderDoors();

    expect(screen.getByRole('link', { name: 'Belum punya? Buka library' }).getAttribute('href')).toBe(
      '/library',
    );
  });

  it('calls onUpload when the upload door is clicked', async () => {
    const user = userEvent.setup();
    const { onUpload } = renderDoors();

    await user.click(screen.getByRole('button', { name: 'Punya file? Unggah' }));

    expect(onUpload).toHaveBeenCalledTimes(1);
  });

  it('keeps both doors equal squircle tiles and neither Racing Red', () => {
    renderDoors();

    for (const door of [
      screen.getByRole('button', { name: 'Punya file? Unggah' }),
      screen.getByRole('link', { name: 'Belum punya? Buka library' }),
    ]) {
      expect(door.className).toContain('sq-tile');
      expect(door.getAttribute('data-squircle')).toBe('14');
      expect(door.className).not.toContain('racing');
    }
  });

  it('comes before the stage in DOM order, so phones see it first', () => {
    const { container } = renderDoors();
    const door = screen.getByRole('button', { name: 'Punya file? Unggah' });
    const stage = screen.getByLabelText('stage');

    expect(container.contains(door)).toBe(true);
    expect(door.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('reads in English', () => {
    renderDoors(vi.fn(), 'en');

    expect(screen.getByRole('button', { name: 'Got a file? Upload' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'No file yet? Browse the library' })).toBeTruthy();
  });
});
