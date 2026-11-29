import { can } from '@plastix/auth/roles';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { AdminPageHeader } from '@/components/admin/admin-page-header.tsx';
import { ApplyFactorButton } from '@/components/admin/apply-factor-button.tsx';
import { RevenueChart } from '@/components/admin/revenue-chart.tsx';
import { Button } from '@/components/ui/button.tsx';
import { focusRing } from '@/components/ui/tone.ts';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { cx } from '@/lib/cx.ts';
import { formatIdr } from '@/lib/library-format.ts';
import { one, type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import {
  calibrationData,
  funnelData,
  operationsReport,
  salesReport,
} from '@/lib/server/admin/admin-reports.ts';
import { resolveRange } from '@/lib/server/admin/report-range.ts';
import { listSearchMisses } from '@/lib/server/admin-catalog.ts';

export const dynamic = 'force-dynamic';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'adminReports.title');

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      data-squircle={28}
      className="sq-panel flex flex-col gap-5 border border-line bg-raised p-5 sm:p-6"
    >
      <h2 id={id} className="text-[18px] font-extrabold font-stretch-[110%] text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div data-squircle={14} className="sq-tile flex flex-col gap-1 border border-line bg-paper px-4 py-3">
      <dt className="text-[12px] font-semibold text-ink-soft">{label}</dt>
      <dd className="font-mono text-[20px] leading-tight font-semibold tracking-[-0.01em] text-ink">
        {value}
      </dd>
      {sub && <dd className="text-[12px] text-ink-soft">{sub}</dd>}
    </div>
  );
}

export default async function AdminReportsPage({ params, searchParams }: PageProps) {
  await pageLocale(params);
  const session = await requireSession('/admin/reports', { staff: true, permission: { report: ['read'] } });
  const t = await getTranslations('adminReports');
  const format = await getFormatter();
  const search = await searchParams;
  const range = resolveRange({ from: one(search.from), to: one(search.to) });
  const db = getDb();
  const [sales, ops, calibration, funnel, misses] = await Promise.all([
    salesReport(db, range),
    operationsReport(db, range),
    calibrationData(db),
    funnelData(db, range),
    listSearchMisses(db, 15),
  ]);
  const canApply = can(session.user.role, { printer: ['write'] });
  const pct = (n: number | null) => (n === null ? '—' : `${format.number(n, { maximumFractionDigits: 1 })}%`);
  const funnelMax = Math.max(1, ...funnel.map((s) => s.sessions));
  const report = calibration.report;

  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[72rem] flex-col gap-6 px-4 pt-6 pb-24 sm:px-10 sm:pt-10"
    >
      <AdminPageHeader back={t('back')} title={t('title')} lede={t('lede')} />

      <search>
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label={t('rangeLabel')}>
          {(['from', 'to'] as const).map((k) => (
            <div key={k} className="flex flex-col gap-1.5">
              <label htmlFor={`range-${k}`} className="text-[13px] font-medium text-ink">
                {t(`range.${k}`)}
              </label>
              <input
                id={`range-${k}`}
                name={k}
                type="date"
                defaultValue={range[k]}
                data-squircle={12}
                className={cx(
                  'sq-control h-11 border border-line bg-raised px-3 text-base text-ink',
                  focusRing.paper,
                )}
              />
            </div>
          ))}
          <Button variant="secondary" type="submit" className="h-11">
            {t('apply')}
          </Button>
          <p className="basis-full font-mono text-[12px] text-ink-soft">
            {t('rangeDays', { days: range.days })}
          </p>
        </form>
      </search>

      <Section id="sales-title" title={t('salesTitle')}>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Tile label={t('revenue')} value={`Rp ${formatIdr(sales.revenueIdr)}`} sub={t('revenueSub')} />
          <Tile label={t('orders')} value={format.number(sales.orders)} />
          <Tile label={t('aov')} value={`Rp ${formatIdr(sales.aovIdr)}`} />
          <Tile label={t('refunds')} value={`Rp ${formatIdr(sales.refundsIdr)}`} />
          <Tile label={t('net')} value={`Rp ${formatIdr(sales.netIdr)}`} />
        </dl>
        <RevenueChart days={sales.byDay} />
        <div className="grid gap-5 md:grid-cols-2">
          {(
            [
              [
                'byItemType',
                sales.byItemType.map((r) => [t(`itemType.${r.itemType}`), r.revenueIdr, r.units] as const),
              ],
              ['byMaterial', sales.byMaterial.map((r) => [r.materialCode, r.revenueIdr, r.units] as const)],
            ] as const
          ).map(([key, rows]) => (
            <table key={key} className="w-full text-left text-[13.5px]">
              <caption className="mb-2 text-left text-[14px] font-semibold text-ink">{t(key)}</caption>
              <thead className="text-[12px] text-ink-soft">
                <tr>
                  <th className="py-1 font-semibold">{t('segment')}</th>
                  <th className="py-1 text-right font-semibold">{t('units')}</th>
                  <th className="py-1 text-right font-semibold">{t('revenue')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-2 text-ink-soft">
                      {t('noData')}
                    </td>
                  </tr>
                )}
                {rows.map(([name, revenue, units]) => (
                  <tr key={name}>
                    <td className="py-1.5 text-ink">{name}</td>
                    <td className="py-1.5 text-right font-mono text-ink">{units}</td>
                    <td className="py-1.5 text-right font-mono text-ink">Rp {formatIdr(revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </Section>

      <Section id="funnel-title" title={t('funnelTitle')}>
        <p className="text-[13px] text-ink-soft">{t('funnelHint')}</p>
        <ol className="flex flex-col gap-2.5">
          {funnel.map((s) => (
            <li
              key={s.stage}
              className="grid grid-cols-[8.5rem_1fr] items-center gap-3 sm:grid-cols-[11rem_1fr_11rem]"
            >
              <span className="text-[13.5px] text-ink">{t(`stages.${s.stage}`)}</span>
              <div className="flex items-center gap-2">
                <div
                  className="h-5 min-w-px rounded-r-[4px] bg-glacier-deep"
                  style={{ width: `${(s.sessions / funnelMax) * 100}%` }}
                  aria-hidden="true"
                />
                <span className="font-mono text-[13px] text-ink">{format.number(s.sessions)}</span>
              </div>
              <span className="col-span-2 font-mono text-[12px] text-ink-soft sm:col-span-1 sm:text-right">
                {s.fromPreviousPct === null ? '' : t('fromPrevious', { pct: pct(s.fromPreviousPct) })}
              </span>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="ops-title" title={t('opsTitle')}>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Tile label={t('completedJobs')} value={format.number(ops.completedJobs)} />
          <Tile
            label={t('failureRate')}
            value={pct(ops.failureRatePct)}
            sub={t('failedJobs', { count: ops.failedJobs })}
          />
          <Tile label={t('printHours')} value={format.number(ops.printHours, { maximumFractionDigits: 1 })} />
          <Tile label={t('shippedOrders')} value={format.number(ops.shippedOrders)} />
          <Tile
            label={t('leadTime')}
            value={
              ops.medianLeadTimeHours === null
                ? '—'
                : t('hours', { h: format.number(ops.medianLeadTimeHours, { maximumFractionDigits: 1 }) })
            }
          />
        </dl>
      </Section>

      <Section id="calibration-title" title={t('calibrationTitle')}>
        <p
          data-squircle={14}
          className={cx(
            'sq-tile flex items-start gap-3 border p-4 text-[14px] font-medium',
            report.gatePass ? 'border-ok/30 bg-ok/5 text-ok-ink' : 'border-fail/30 bg-fail/5 text-fail',
          )}
        >
          {report.gatePass ? (
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {report.gatePass ? t('gatePass') : t('gateFail')}
            {!report.gatePass && report.reasons.length > 0 && (
              <span className="mt-1 block font-normal">
                {report.reasons.map((r) => t(`gateReasons.${r.code}`, r)).join(' · ')}
              </span>
            )}
          </span>
        </p>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label={t('runs')} value={format.number(report.runs)} />
          <Tile
            label={t('weightError')}
            value={pct(report.runs > 0 ? report.weightMapePct : null)}
            sub={t('weightTarget')}
          />
          <Tile label={t('timeErrorRaw')} value={pct(report.runs > 0 ? report.timeMapeRawPct : null)} />
          <Tile
            label={t('timeErrorCorrected')}
            value={pct(report.runs > 0 ? report.timeMapeCorrectedPct : null)}
            sub={t('timeTarget')}
          />
        </dl>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-left text-[13.5px]">
            <caption className="mb-2 text-left text-[14px] font-semibold text-ink">
              {t('factorTitle')}
            </caption>
            <thead className="text-[12px] text-ink-soft">
              <tr>
                <th className="py-1 font-semibold">{t('printer')}</th>
                <th className="py-1 text-right font-semibold">{t('prints')}</th>
                <th className="py-1 text-right font-semibold">{t('currentFactor')}</th>
                <th className="py-1 text-right font-semibold">{t('suggestedFactor')}</th>
                {canApply && <th className="py-1" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {calibration.printers.map((p) => (
                <tr key={p.printerId}>
                  <td className="py-2 text-ink">{p.name}</td>
                  <td className="py-2 text-right font-mono">{p.runs}</td>
                  <td className="py-2 text-right font-mono">
                    {format.number(p.currentFactor, { maximumFractionDigits: 4 })}
                  </td>
                  <td className="py-2 text-right font-mono">
                    {p.suggestedFactor === null
                      ? '—'
                      : format.number(p.suggestedFactor, { maximumFractionDigits: 4 })}
                  </td>
                  {canApply && (
                    <td className="py-2 pl-3 text-right">
                      {p.suggestedFactor !== null &&
                        Math.abs(p.suggestedFactor - p.currentFactor) >= 0.0001 && (
                          <ApplyFactorButton printerId={p.printerId} factor={p.suggestedFactor} />
                        )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {report.byCombo.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-[13px]">
              <caption className="mb-2 text-left text-[14px] font-semibold text-ink">{t('combos')}</caption>
              <thead className="text-[12px] text-ink-soft">
                <tr>
                  <th className="py-1 font-semibold">{t('combo')}</th>
                  <th className="py-1 text-right font-semibold">{t('prints')}</th>
                  <th className="py-1 text-right font-semibold">{t('weightError')}</th>
                  <th className="py-1 text-right font-semibold">{t('timeErrorCorrected')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono">
                {report.byCombo.map((c) => (
                  <tr key={c.combo}>
                    <td className="py-1.5 break-all">{c.combo}</td>
                    <td className="py-1.5 text-right">{c.runs}</td>
                    <td className="py-1.5 text-right">{pct(c.weightMapePct)}</td>
                    <td className={cx('py-1.5 text-right', !c.pass && 'text-fail')}>
                      {pct(c.timeMapeCorrectedPct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section id="misses-title" title={t('missesTitle')}>
        {misses.length === 0 ? (
          <p className="text-[14px] text-ink-soft">{t('noMisses')}</p>
        ) : (
          <ol className="grid gap-x-6 gap-y-1.5 text-[13.5px] sm:grid-cols-2">
            {misses.map((m) => (
              <li key={m.id} className="flex items-baseline justify-between gap-3 border-b border-line py-1">
                <span className="truncate text-ink">{m.normalizedQuery}</span>
                <span className="font-mono text-ink-soft">×{m.hitCount}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </main>
  );
}
