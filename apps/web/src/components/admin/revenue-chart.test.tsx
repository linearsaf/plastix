import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it } from 'vitest';
import messages from '../../../messages/id.json' with { type: 'json' };
import { RevenueChart } from './revenue-chart.tsx';

const days = [
  { day: '2026-11-27', revenueIdr: 0, orders: 0 },
  { day: '2026-11-28', revenueIdr: 125_000, orders: 1 },
  { day: '2026-11-29', revenueIdr: 250_000, orders: 2 },
];

const renderChart = () =>
  render(
    <NextIntlClientProvider locale="id" messages={messages} timeZone="Asia/Jakarta">
      <RevenueChart days={days} />
    </NextIntlClientProvider>,
  );

afterEach(cleanup);

describe('RevenueChart', () => {
  it('draws one bar per day with revenue and names the series in its caption', () => {
    const { container } = renderChart();
    expect(screen.getByText('Pendapatan lunas per hari')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /3 hari/ })).toBeInTheDocument();
    // Zero days draw no bar, only a hit target.
    expect(container.querySelectorAll('path')).toHaveLength(2);
  });

  it('shows the exact value of the hovered day', () => {
    const { container } = renderChart();
    const targets = container.querySelectorAll('rect');
    const last = targets[2];
    if (!last) throw new Error('hit target missing');
    fireEvent.pointerEnter(last);
    expect(screen.getByRole('status')).toHaveTextContent('Rp 250.000');
    expect(screen.getByRole('status')).toHaveTextContent('2 pesanan');
  });

  it('offers a table of the days with sales', () => {
    renderChart();
    const rows = screen.getAllByRole('row');
    // header + two days with orders
    expect(rows).toHaveLength(3);
    expect(rows[2]).toHaveTextContent('2026-11-29');
  });
});
