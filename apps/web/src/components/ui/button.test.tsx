import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button.tsx';

describe('Button', () => {
  it('is a non-submitting button by default', () => {
    render(<Button variant="primary">Pilih file</Button>);
    expect(screen.getByRole('button', { name: 'Pilih file' }).getAttribute('type')).toBe('button');
  });

  it('marks itself busy and swallows clicks while loading', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button variant="primary" loading onClick={onClick}>
        Pilih file
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Pilih file' });
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('calls onClick when idle', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button variant="secondary" onClick={onClick}>
        Coba file contoh
      </Button>,
    );

    await user.click(screen.getByRole('button', { name: 'Coba file contoh' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders a locale-aware link when given href', () => {
    render(
      <NextIntlClientProvider locale="en" messages={{}}>
        <Button variant="ghost" href="/library">
          Library
        </Button>
      </NextIntlClientProvider>,
    );

    const link = screen.getByRole('link', { name: 'Library' });
    expect(link.getAttribute('href')).toBe('/en/library');
  });
});
