import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type DemoMaterial, type DemoPreset, demoQuote } from '@/lib/demo-quote.ts';
import type { ModelLoading } from '@/lib/model-state.ts';
import { MOMENT_MS } from '@/lib/stage-motion.ts';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { ConfiguratorPanel, type UserModel } from './configurator-panel.tsx';

const rupiah = (n: number) => `Rp ${new Intl.NumberFormat('id-ID').format(n)}`;

function Harness({
  locale = 'id',
  userModel,
  loading,
  onChooseFile = () => {},
  slots,
  primary,
}: {
  locale?: 'id' | 'en';
  userModel?: UserModel;
  loading?: ModelLoading;
  onChooseFile?: () => void;
  slots?: string[];
  primary?: number;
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
        {...(slots ? { slots } : {})}
        {...(primary === undefined ? {} : { primary })}
        {...(userModel ? { userModel } : {})}
        {...(loading ? { loading } : {})}
      />
    </NextIntlClientProvider>
  );
}

function priceCell() {
  return screen.getByText('Harga / unit').parentElement as HTMLElement;
}

describe('ConfiguratorPanel colour readout', () => {
  const readout = () => screen.getByText(/^Warna · /);

  it('names the one colour of a single-colour print and points to the plate', () => {
    render(<Harness slots={['pla-hijau']} />);
    expect(readout().textContent).toBe('Warna · Hijau (ubah di pelat)');
  });

  it('names every slot of a multi-colour PLA print', () => {
    render(<Harness slots={['pla-hijau', 'pla-abu']} />);
    expect(readout().textContent).toBe('Warna · Hijau + Abu (ubah di pelat)');
  });

  it('collapses to the dominant slot for single-colour materials', async () => {
    const user = userEvent.setup();
    render(<Harness slots={['abs-hitam', 'abs-abu']} primary={1} />);
    await user.click(screen.getByRole('radio', { name: 'ABS' }));
    expect(readout().textContent).toBe('Warna · Abu (ubah di pelat)');
  });

  it('speaks English', () => {
    render(<Harness locale="en" slots={['pla-hijau']} />);
    expect(screen.getByText(/^Colour · /).textContent).toBe('Colour · Hijau (change on the plate)');
  });
});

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

  it('picks the material alone, from PLA, PETG, ABS, ASA and TPU; colours live on the plate', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const group = screen.getByRole('radiogroup', { name: 'Material' });
    const radios = Array.from(group.querySelectorAll('[role="radio"]'));
    expect(radios.map((r) => r.textContent)).toEqual(['PLA', 'PETG', 'ABS', 'ASA', 'TPU']);
    expect(radios[0]?.getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText(/hijau|bening|plum/i)).toBeNull();

    await user.click(screen.getByRole('radio', { name: 'ASA' }));

    expect(priceCell().textContent).toContain(rupiah(demoQuote('asa', 'standar').priceIdr));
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

  it('announces the loaded model and why its price waits in the polite status line', () => {
    render(<Harness userModel={{ name: 'stand-hp-meja.stl', sizeMm: [70, 80, 77.18] }} />);

    expect(screen.getByRole('status').textContent).toBe(
      'stand-hp-meja.stl dimuat — 70 × 80 × 77,2 mm. Harga dihitung setelah slicing.',
    );
  });

  it('announces the loaded model in English too', () => {
    render(<Harness locale="en" userModel={{ name: 'stand-hp-meja.stl', sizeMm: [70, 80, 77.18] }} />);

    expect(screen.getByRole('status').textContent).toBe(
      'stand-hp-meja.stl loaded — 70 × 80 × 77.2 mm. The price is calculated after slicing.',
    );
  });

  it('shows reading progress on the progress bar while a file loads', () => {
    render(<Harness loading={{ name: 'patung.stl', progress: 0.42, phase: 'read' }} />);

    const bar = screen.getByRole('progressbar', { name: 'Progres membaca file' });
    expect(bar.getAttribute('aria-valuenow')).toBe('42');
    expect(screen.getByRole('status').textContent).toBe('Membaca patung.stl…');
    expect(screen.getByText('patung.stl')).toBeTruthy();
    // The sample quote loses its "Contoh" label while a file is read, so it steps aside too.
    expect(priceCell().textContent).toContain('—');
    expect(priceCell().textContent).not.toContain('Rp');
  });

  describe('when a model lands', () => {
    afterEach(() => {
      vi.useRealTimers();
      Reflect.deleteProperty(window, 'matchMedia');
    });

    function sizeLine() {
      return screen.getByText(/× .* mm$/, { selector: 'p' }).textContent;
    }

    it('counts the measurements up with the dimension lines', () => {
      vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
      render(<Harness userModel={{ name: 'stand-hp-meja.stl', sizeMm: [70, 80, 77.18] }} />);

      expect(sizeLine()).toBe('0 × 0 × 0 mm');

      act(() => {
        vi.advanceTimersByTime(MOMENT_MS + 100);
      });

      expect(sizeLine()).toBe('70 × 80 × 77,2 mm');
    });

    it('shows the final measurements at once with reduced motion', () => {
      window.matchMedia = vi.fn((query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(() => false),
      }));
      vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
      render(<Harness userModel={{ name: 'stand-hp-meja.stl', sizeMm: [70, 80, 77.18] }} />);

      expect(sizeLine()).toBe('70 × 80 × 77,2 mm');
      expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
    });
  });

  it('asks the workbench to open the file picker', async () => {
    const user = userEvent.setup();
    const onChooseFile = vi.fn();
    render(<Harness onChooseFile={onChooseFile} />);

    await user.click(screen.getByRole('button', { name: 'Unggah File 3D' }));

    expect(onChooseFile).toHaveBeenCalledTimes(1);
  });

  it('explains the chosen material in one plain line', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.getByText(/Ekonomis & halus/)).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'TPU' }));
    expect(screen.getByText(/Lentur dan tahan benturan/)).toBeTruthy();
    expect(screen.queryByText(/Ekonomis & halus/)).toBeNull();
  });

  it('tags Standar as the recommended quality', () => {
    render(<Harness />);

    expect(screen.getByRole('radio', { name: /Standar.*Rekomendasi/ })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /Detail.*Rekomendasi/ })).toBeNull();
  });

  it('links to the catalogue and scrolls to the homepage section when it is there', async () => {
    const user = userEvent.setup();
    const section = document.createElement('section');
    section.id = 'model-siap-cetak';
    const scrollIntoView = vi.fn();
    section.scrollIntoView = scrollIntoView;
    document.body.append(section);
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    try {
      render(<Harness />);
      const link = screen.getByRole('link', { name: /Belum punya file 3D\? Jelajahi katalog siap cetak/ });
      expect(link.getAttribute('href')).toContain('/library');

      await user.click(link);

      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    } finally {
      section.remove();
      vi.unstubAllGlobals();
    }
  });
});
