import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { type DemoMaterial, type DemoPreset, demoQuote } from '@/lib/demo-quote.ts';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { ConfiguratorPanel, type UserModel } from './configurator-panel.tsx';

const rupiah = (n: number) => `Rp ${new Intl.NumberFormat('id-ID').format(n)}`;

function Harness({
  locale = 'id',
  userModel,
  onChooseFile = () => {},
}: {
  locale?: 'id' | 'en';
  userModel?: UserModel;
  onChooseFile?: () => void;
}) {
  const [material, setMaterial] = useState<DemoMaterial>('pla');
  const [preset, setPreset] = useState<DemoPreset>('standar');
  return (
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      <ConfiguratorPanel
        material={material}
        preset={preset}
        onMaterialChange={setMaterial}
        onPresetChange={setPreset}
        onChooseFile={onChooseFile}
        {...(userModel ? { userModel } : {})}
      />
    </NextIntlClientProvider>
  );
}

function priceCell() {
  return screen.getByText('Harga / unit').parentElement as HTMLElement;
}

describe('ConfiguratorPanel', () => {
  it('shows the labelled sample quote for PLA Standar', () => {
    render(<Harness />);

    expect(priceCell().textContent).toContain('Rp 38.500');
    expect(screen.getByText('Berat').parentElement?.textContent).toContain('41');
    expect(screen.getByText('Waktu mesin').parentElement?.textContent).toContain('2 j 18 m');
    const panel = screen.getByRole('region', { name: 'Konfigurasi cetak' });
    expect(panel.textContent).toContain('Contoh');
    expect(panel.textContent).toContain('slicing 34 dtk · 6/6 lolos');
  });

  it('reprices when the Kuat preset is chosen', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('radio', { name: /^Kuat/ }));

    expect(priceCell().textContent).toContain(rupiah(demoQuote('pla', 'kuat').priceIdr));
    expect(priceCell().textContent).not.toContain('Rp 38.500');
  });

  it('announces the new quote in one polite status line when the preset changes', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const status = screen.getByRole('status');

    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe(
      'Contoh: berat 41 gram, waktu mesin 2 jam 18 menit, harga Rp 38.500 per unit',
    );

    await user.click(screen.getByRole('radio', { name: /^Kuat/ }));

    const kuat = demoQuote('pla', 'kuat');
    expect(screen.getByRole('status').textContent).toBe(
      `Contoh: berat ${kuat.weightG} gram, waktu mesin ${Math.floor(kuat.timeMin / 60)} jam ${
        kuat.timeMin % 60
      } menit, harga ${rupiah(kuat.priceIdr)} per unit`,
    );
  });

  it('reprices when another material is chosen', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('radio', { name: 'TPU' }));

    expect(priceCell().textContent).toContain(rupiah(demoQuote('tpu', 'standar').priceIdr));
  });

  it('formats Rupiah the Indonesian way in English too', () => {
    render(<Harness locale="en" />);

    expect(screen.getByText('Price / unit').parentElement?.textContent).toContain('Rp 38.500');
    expect(screen.getByText('Machine time').parentElement?.textContent).toContain('2h 18m');
    expect(screen.getByRole('status').textContent).toBe(
      'Sample: weight 41 grams, machine time 2 hours 18 minutes, price Rp 38.500 per unit',
    );
  });

  it('shows dashes and the pending-slicing note for the visitor’s own model', () => {
    render(<Harness userModel={{ name: 'braket-rak.stl', sizeMm: [120, 40, 18] }} />);

    expect(priceCell().textContent).toContain('—');
    expect(priceCell().textContent).not.toContain('Rp');
    expect(screen.getByText('Berat').parentElement?.textContent).toContain('—');
    expect(screen.getByText('Waktu mesin').parentElement?.textContent).toContain('—');
    expect(screen.getByText(id.home.panel.pendingSlicing)).toBeTruthy();
    expect(screen.getByText('braket-rak.stl')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Konfigurasi cetak' }).textContent).not.toContain('6/6 lolos');
  });

  it('asks the workbench to open the file picker', async () => {
    const user = userEvent.setup();
    const onChooseFile = vi.fn();
    render(<Harness onChooseFile={onChooseFile} />);

    await user.click(screen.getByRole('button', { name: 'Pilih file' }));

    expect(onChooseFile).toHaveBeenCalledTimes(1);
  });
});
