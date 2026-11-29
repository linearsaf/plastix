import type { OrderStatus } from '@plastix/core';
import { AlertTriangle } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/tone.ts';
import { Link } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import type { Overview } from '@/lib/server/admin/admin-reports.ts';
import type { SliceQueueCounts } from '@/lib/server/admin/slice-queue-counts.ts';

const card = 'sq-tile flex flex-col gap-3 border border-line bg-raised p-4';

/** What needs attention today (PRD §9 "Ringkasan"): open orders, reviews, printers, low stock, slicing. */
export function AdminOverview({
  overview,
  slicing,
}: {
  overview: Overview;
  slicing: SliceQueueCounts | null;
}) {
  const t = useTranslations('admin.overview');
  const tStatus = useTranslations('order.status');
  const format = useFormatter();
  return (
    <section aria-labelledby="overview-title" className="flex flex-col gap-3">
      <h2 id="overview-title" className="text-[18px] font-extrabold font-stretch-[110%] text-ink">
        {t('title')}
      </h2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {overview.orders.map((o) => (
          <li key={o.status}>
            <Link
              href={{ pathname: '/admin/orders', query: { status: o.status } }}
              data-squircle={14}
              className={cx(
                'sq-tile flex h-full flex-col gap-1 border border-line bg-raised px-3 py-2.5 hover:border-glacier-deep',
                focusRing.paper,
              )}
            >
              <span className="font-mono text-[22px] leading-none font-semibold text-ink">{o.count}</span>
              <span className="text-[12px] leading-tight text-ink-soft">
                {tStatus(o.status as OrderStatus)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="grid gap-3 md:grid-cols-3">
        <div data-squircle={14} className={card}>
          <h3 className="text-[14px] font-semibold text-ink">{t('work')}</h3>
          <Link
            href="/admin/reviews"
            className="flex items-baseline justify-between text-[14px] text-ink hover:underline"
          >
            {t('reviews')}
            <span className={cx('font-mono font-semibold', overview.pendingReviews > 0 && 'text-fail')}>
              {overview.pendingReviews}
            </span>
          </Link>
          <p className="flex items-baseline justify-between text-[14px] text-ink">
            {t('slicing')}
            <span className="font-mono text-ink-soft">
              {slicing
                ? t('slicingCounts', { waiting: slicing.waiting, active: slicing.active })
                : t('unknown')}
            </span>
          </p>
          {slicing && slicing.failed > 0 && (
            <p className="text-[13px] text-fail">{t('slicingFailed', { count: slicing.failed })}</p>
          )}
        </div>
        <div data-squircle={14} className={card}>
          <h3 className="text-[14px] font-semibold text-ink">{t('printers')}</h3>
          <ul className="flex flex-col gap-1.5">
            {overview.printers.map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-2 text-[14px]">
                <span className="truncate text-ink">{p.name}</span>
                <span className={cx('font-medium', p.status === 'ACTIVE' ? 'text-ok-ink' : 'text-fail')}>
                  {t(`printerStatus.${p.status}`)}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div data-squircle={14} className={card}>
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
            {overview.criticalStock.length > 0 && (
              <AlertTriangle className="size-4 text-fail" aria-hidden="true" />
            )}
            {t('lowStock', { count: overview.criticalStock.length })}
          </h3>
          {overview.criticalStock.length === 0 ? (
            <p className="text-[13.5px] text-ink-soft">{t('stockOk')}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {overview.criticalStock.slice(0, 5).map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2 text-[13.5px]">
                  <span className="flex min-w-0 items-center gap-2 text-ink">
                    <span
                      data-squircle={7}
                      className="sq-swatch size-4 shrink-0 border border-ink/10"
                      style={{ backgroundColor: f.colorHex }}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {f.materialCode} {f.colorName}
                    </span>
                  </span>
                  <span className="font-mono text-fail">{format.number(f.availableGrams)} g</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/admin/materials" className="text-[13px] font-medium text-ink-soft hover:text-ink">
            {t('openMaterials')}
          </Link>
        </div>
      </div>
    </section>
  );
}
