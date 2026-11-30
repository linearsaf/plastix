import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import type { GuideMaterial, GuidePreset } from '@/lib/server/materials-guide.ts';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { MaterialsGuide } from './materials-guide.tsx';

vi.mock('@/i18n/navigation.ts', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={String(href)} {...rest}>
      {children}
    </a>
  ),
}));

const MATERIALS: GuideMaterial[] = [
  { code: 'PLA', name: 'PLA', supportsMultiColor: true },
  { code: 'PETG', name: 'PETG', supportsMultiColor: true },
  { code: 'ABS', name: 'ABS', supportsMultiColor: false },
  { code: 'ASA', name: 'ASA', supportsMultiColor: false },
  { code: 'TPU', name: 'TPU 95A', supportsMultiColor: false },
];

function preset(code: string, name: string, layer: number, infill: number, isDefault = false): GuidePreset {
  return { code, name, layerHeightMm: layer, infillPercent: infill, nozzleDiameterMm: 0.4, isDefault };
}

const PRESETS: GuidePreset[] = [
  preset('detail', 'Detail', 0.12, 15),
  preset('standar', 'Standar', 0.2, 15, true),
  preset('cepat', 'Cepat', 0.24, 15),
  preset('kuat', 'Kuat', 0.2, 35),
];

function renderIt(
  materials: readonly GuideMaterial[] = MATERIALS,
  presets: readonly GuidePreset[] = PRESETS,
  locale: 'id' | 'en' = 'id',
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      <MaterialsGuide materials={materials} presets={presets} />
    </NextIntlClientProvider>,
  );
}

describe('MaterialsGuide', () => {
  it('localises preset names by code and falls back to the database name', () => {
    const extra = [...PRESETS, preset('khusus', 'Khusus', 0.16, 20)];
    const { unmount } = renderIt(MATERIALS, extra, 'en');
    const list = screen.getByRole('list', { name: 'Print quality presets' });
    expect(list).toHaveTextContent('Standard');
    expect(list).toHaveTextContent('Fast');
    expect(list).toHaveTextContent('Strong');
    expect(list).not.toHaveTextContent('Standar ');
    expect(list).toHaveTextContent('Khusus');
    unmount();
    renderIt(MATERIALS, extra, 'id');
    expect(screen.getByRole('list', { name: 'Preset kualitas cetak' })).toHaveTextContent('Standar');
  });

  it('renders one table row per material it is given, with scoped headers', () => {
    renderIt();
    const table = screen.getByRole('table', { name: 'Material dan multi-warna AMS' });
    const heads = within(table).getAllByRole('columnheader');
    expect(heads).toHaveLength(2);
    for (const th of heads) expect(th).toHaveAttribute('scope', 'col');
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(5);
    for (const name of ['PLA', 'PETG', 'ABS', 'ASA', 'TPU 95A']) {
      expect(within(table).getByRole('rowheader', { name })).toHaveAttribute('scope', 'row');
    }
  });

  it('shows only the materials passed in (inactive ones are filtered upstream)', () => {
    renderIt(MATERIALS.filter((m) => m.code !== 'ASA'));
    expect(screen.queryByRole('rowheader', { name: 'ASA' })).toBeNull();
    expect(screen.getAllByRole('rowheader')).toHaveLength(4);
  });

  it('marks AMS multi-colour (up to 4 slots) only for PLA and PETG', () => {
    renderIt();
    const row = (name: string) => screen.getByRole('rowheader', { name }).closest('tr') as HTMLElement;
    expect(row('PLA')).toHaveTextContent('Sampai 4 slot warna');
    expect(row('PETG')).toHaveTextContent('Sampai 4 slot warna');
    for (const name of ['ABS', 'ASA', 'TPU 95A']) {
      expect(row(name)).toHaveTextContent('Satu warna');
      expect(row(name)).not.toHaveTextContent('slot');
    }
  });

  it('lists the presets with id-ID layer heights and the 0,4 mm nozzle', () => {
    renderIt();
    const items = within(screen.getByRole('list', { name: 'Preset kualitas cetak' })).getAllByRole(
      'listitem',
    );
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent('Detail');
    expect(items[0]).toHaveTextContent('0,12 mm');
    expect(screen.getByText('Nozzle 0,4 mm')).toBeInTheDocument();
    expect(items[0]).not.toHaveTextContent('default');
    expect(items[1]).toHaveTextContent('0,20 mm');
    expect(items[1]).toHaveTextContent('default');
    expect(items[2]).toHaveTextContent('0,24 mm');
    expect(items[3]).toHaveTextContent('35 %');
  });

  it('does not invent tolerance numbers and points to the policies page', () => {
    const { container } = renderIt();
    expect(container.textContent).not.toMatch(/±|toleransi\s*[:0-9]/i);
    expect(screen.getByRole('link', { name: 'Baca kebijakan toko' })).toHaveAttribute('href', '/kebijakan');
  });

  it('drops the table when no materials loaded and renders nothing when both are empty', () => {
    const { container, rerender } = renderIt([], PRESETS);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    rerender(
      <NextIntlClientProvider locale="id" messages={id}>
        <MaterialsGuide materials={[]} presets={[]} />
      </NextIntlClientProvider>,
    );
    expect(container.innerHTML).toBe('');
  });

  it('formats layer heights per locale in English', () => {
    renderIt(MATERIALS, PRESETS, 'en');
    expect(screen.getByRole('list', { name: 'Print quality presets' })).toHaveTextContent('0.12 mm');
  });
});
