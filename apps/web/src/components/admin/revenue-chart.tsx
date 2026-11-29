'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { formatIdr } from '@/lib/library-format.ts';

export type RevenueDay = { day: string; revenueIdr: number; orders: number };

const HEIGHT = 168;
const PAD_TOP = 12;
const PAD_BOTTOM = 24;
const SLOT = 24;
const MAX_BAR = 16;
const RADIUS = 4;

/** Bar with a 4px rounded data end and a square foot on the baseline. */
function barPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(RADIUS, w / 2, h);
  const base = y + h;
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`;
}

/**
 * Paid revenue per Jakarta day: one series, so no legend; the title names it. A per-bar hover
 * tooltip and a table view carry the exact values (the bar colour is under 3:1 on white).
 */
export function RevenueChart({ days }: { days: RevenueDay[] }) {
  const t = useTranslations('adminReports');
  const format = useFormatter();
  const titleId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.revenueIdr));
  const width = days.length * SLOT;
  const plot = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const barW = Math.min(MAX_BAR, SLOT - 4);
  const label = (day: string) =>
    format.dateTime(new Date(`${day}T00:00:00Z`), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const compact = (n: number) => `Rp ${format.number(n, { notation: 'compact', maximumFractionDigits: 1 })}`;
  const ticks = [0, Math.round(days.length / 2), days.length - 1].filter((i, n, arr) => arr.indexOf(i) === n);
  const active = hover === null ? null : days[hover];

  return (
    <figure className="flex flex-col gap-3" aria-labelledby={titleId}>
      <figcaption id={titleId} className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[15px] font-bold text-ink">{t('revenueChart')}</span>
        <span className="font-mono text-[12px] text-ink-soft">
          {t('peak', { amount: compact(max === 1 ? 0 : max) })}
        </span>
      </figcaption>
      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="block h-[168px] w-full overflow-visible"
          role="img"
          aria-label={t('revenueChartLabel', { days: days.length })}
          onPointerLeave={() => setHover(null)}
        >
          {[0.5, 1].map((f) => (
            <line
              key={f}
              x1={0}
              x2={width}
              y1={PAD_TOP + plot * (1 - f)}
              y2={PAD_TOP + plot * (1 - f)}
              className="stroke-line"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {days.map((d, i) => {
            const h = (d.revenueIdr / max) * plot;
            const x = i * SLOT + (SLOT - barW) / 2;
            return (
              <g key={d.day}>
                {h > 0 && (
                  <path
                    d={barPath(x, PAD_TOP + plot - h, barW, h)}
                    className={hover === i ? 'fill-glacier-ink' : 'fill-glacier-deep'}
                  />
                )}
                {/* Hit target: the whole slot, taller than the bar. */}
                <rect
                  x={i * SLOT}
                  y={0}
                  width={SLOT}
                  height={HEIGHT - PAD_BOTTOM}
                  fill="transparent"
                  onPointerEnter={() => setHover(i)}
                />
              </g>
            );
          })}
          <line
            x1={0}
            x2={width}
            y1={PAD_TOP + plot}
            y2={PAD_TOP + plot}
            className="stroke-line-strong"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-between font-mono text-[11px] text-ink-soft">
          {ticks.map((i) => (
            <span key={i}>{days[i] ? label(days[i].day) : ''}</span>
          ))}
        </div>
        {active && hover !== null && (
          <div
            role="status"
            data-squircle={10}
            className="sq-mark pointer-events-none absolute top-0 z-10 flex -translate-x-1/2 flex-col gap-0.5 border border-line bg-raised px-2.5 py-1.5 text-[12px] whitespace-nowrap shadow-pop"
            style={{ left: `${Math.min(92, Math.max(8, ((hover + 0.5) / days.length) * 100))}%` }}
          >
            <span className="font-semibold text-ink">{label(active.day)}</span>
            <span className="font-mono text-ink">Rp {formatIdr(active.revenueIdr)}</span>
            <span className="text-ink-soft">{t('ordersCount', { count: active.orders })}</span>
          </div>
        )}
      </div>
      <details className="text-[13px]">
        <summary className="w-fit cursor-pointer font-medium text-ink-soft hover:text-ink">
          {t('asTable')}
        </summary>
        <table className="mt-2 w-full text-left font-mono text-[12.5px]">
          <thead className="text-ink-soft">
            <tr>
              <th className="py-1 font-sans font-semibold">{t('day')}</th>
              <th className="py-1 text-right font-sans font-semibold">{t('revenue')}</th>
              <th className="py-1 text-right font-sans font-semibold">{t('orders')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {days
              .filter((d) => d.orders > 0)
              .map((d) => (
                <tr key={d.day}>
                  <td className="py-1">{d.day}</td>
                  <td className="py-1 text-right">Rp {formatIdr(d.revenueIdr)}</td>
                  <td className="py-1 text-right">{d.orders}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
