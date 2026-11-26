import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import { HomeWorkbench } from './home-workbench.tsx';

function renderWorkbench() {
  const view = render(
    <NextIntlClientProvider locale="id" messages={id}>
      <HomeWorkbench hero={<h1>Hero</h1>} />
    </NextIntlClientProvider>,
  );
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { ...view, input };
}

describe('HomeWorkbench', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the hero, the plate and the configurator in one workbench', () => {
    renderWorkbench();

    expect(screen.getByRole('heading', { level: 1, name: 'Hero' })).toBeTruthy();
    expect(screen.getByRole('img', { name: /pelat/i })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Konfigurasi cetak' })).toBeTruthy();
  });

  it('keeps one hidden model file input that "Pilih file" opens', async () => {
    const user = userEvent.setup();
    const { input } = renderWorkbench();
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});

    expect(input.accept).toBe('.stl,.3mf,.obj');
    expect(input.hidden).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Pilih file' }));

    expect(click).toHaveBeenCalledTimes(1);
  });
});
