import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import AdminLayout from '../../app/[locale]/admin/layout.tsx';
import { AdminSections } from './admin-sections.tsx';

const server = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock('@/lib/auth/server.ts', () => server);

const sections = (role: string) => {
  render(
    <NextIntlClientProvider locale="id" messages={id}>
      <AdminSections role={role} />
    </NextIntlClientProvider>,
  );
  return screen.getAllByRole('listitem').map((li) => li.querySelector('span')?.textContent);
};

describe('admin', () => {
  it('is guarded on the server as staff-only for every admin page', async () => {
    server.requireSession.mockResolvedValue({ user: { role: 'operator' } });
    await AdminLayout({ children: null });
    expect(server.requireSession).toHaveBeenCalledWith('/admin', { staff: true });
  });

  it('shows each role only its own areas', () => {
    expect(sections('owner')).toEqual([
      'Pesanan',
      'Antrean produksi',
      'Review manual',
      'Katalog & lisensi',
      'Printer & nozzle',
      'Material & stok',
      'Harga & operasional',
      'Laporan',
    ]);
  });

  it('gives operators orders, production, review, stock and reports', () => {
    expect(sections('operator')).toEqual([
      'Pesanan',
      'Antrean produksi',
      'Review manual',
      'Material & stok',
      'Laporan',
    ]);
  });

  it('gives curators the catalog only', () => {
    expect(sections('curator')).toEqual(['Katalog & lisensi']);
  });
});
