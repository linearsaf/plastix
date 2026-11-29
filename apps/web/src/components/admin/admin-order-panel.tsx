'use client';

import { ORDER_STATUSES, type OrderStatus } from '@plastix/core';
import { AlertTriangle, ArrowLeft, Factory, PackageCheck, RefreshCw, Truck } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { TextField } from '@/components/ui/text-field.tsx';
import { Link, useRouter } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import { formatIdr, splitDuration } from '@/lib/library-format.ts';
import type { Serialized } from '@/lib/serialize.ts';
import type { AdminOrderDetail } from '@/lib/server/admin/admin-orders.ts';
import { NumberField, postAdmin, readNumber, TextAreaField } from './admin-fields.tsx';
import { AdminSheet } from './admin-sheet.tsx';
import { OrderStatusBadge } from './order-status-badge.tsx';

type Detail = Serialized<AdminOrderDetail>;

export interface AdminOrderPanelProps {
  detail: Detail;
  canUpdate: boolean;
  canRefund: boolean;
}

/** The status a history row moved the order to, when it moved it. */
const historyTarget = (payload: unknown): string | null => {
  const to = (payload as { to?: unknown } | null)?.to;
  return typeof to === 'string' && (ORDER_STATUSES as readonly string[]).includes(to) ? to : null;
};

const jakartaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section
      data-squircle={28}
      className={cx('sq-panel flex flex-col gap-4 border border-line bg-raised p-5 sm:p-6', className)}
    >
      <h2 className="text-[16px] font-extrabold font-stretch-[110%] tracking-[-0.01em] text-ink">{title}</h2>
      {children}
    </section>
  );
}

export function AdminOrderPanel({ detail, canUpdate, canRefund }: AdminOrderPanelProps) {
  const t = useTranslations('adminOrders');
  const tStatus = useTranslations('order.status');
  const format = useFormatter();
  const router = useRouter();
  const { order } = detail;
  const status = order.status as OrderStatus;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'cancel' | 'refund' | null>(null);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [trackingQueued, setTrackingQueued] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The worker needs a moment to ask J&T; the pending reload must not outlive the panel.
  useEffect(
    () => () => {
      if (reloadTimer.current) clearTimeout(reloadTimer.current);
    },
    [],
  );

  const paid = order.paidAt !== null;
  const steps = detail.manualSteps;
  const canCancel = canUpdate && steps.includes('cancel') && (!paid || canRefund);
  const canRecordRefund = canRefund && paid && detail.refundableIdr > 0;
  // Admin is the only place to read the courier timeline (complaints), so it outlives delivery.
  const showTrackingHistory = status === 'completed' && (detail.shipment?.trackingHistory.length ?? 0) > 0;
  const base = `/api/admin/orders/${encodeURIComponent(order.orderNumber)}`;

  const errorText = (reason: string) =>
    t.has(`errors.${reason}`) ? t(`errors.${reason}` as never) : t('errors.generic');
  const when = (iso: string | null) =>
    iso
      ? format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })
      : '—';

  async function run(url: string, body: unknown): Promise<boolean> {
    setBusy(true);
    setError(null);
    const res = await postAdmin(url, body);
    setBusy(false);
    if (!res.ok) {
      setError(errorText(res.reason));
      return false;
    }
    setSheet(null);
    router.refresh();
    return true;
  }

  async function refreshTracking() {
    setTrackingBusy(true);
    setTrackingError(null);
    const res = await postAdmin(`${base}/tracking`, {});
    setTrackingBusy(false);
    if (!res.ok) {
      setTrackingQueued(false);
      setTrackingError(errorText(res.reason));
      return;
    }
    setTrackingQueued(true);
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(() => {
      setTrackingQueued(false);
      router.refresh();
    }, 3000);
  }

  function onShip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const awb = String(new FormData(event.currentTarget).get('awb') ?? '');
    void run(`${base}/steps`, { step: 'ship', awb });
  }

  function onCancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '');
    void run(`${base}/cancel`, { reason });
  }

  function onRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(`${base}/refunds`, {
      amountIdr: readNumber(form, 'amount') ?? 0,
      reason: String(form.get('reason') ?? ''),
      transferDate: String(form.get('transferDate') ?? ''),
      transferReference: String(form.get('reference') ?? '') || undefined,
      note: String(form.get('note') ?? '') || undefined,
    });
  }

  const hours = (seconds: number) => {
    const d = splitDuration(seconds);
    return t('duration', { hours: d.hours, minutes: d.minutes });
  };

  return (
    <>
      <header className="flex flex-col gap-3">
        <Link
          href="/admin/orders"
          className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-ink-soft hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('backToList')}
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="font-mono text-[clamp(22px,4.5vw,30px)] leading-tight font-semibold tracking-[-0.02em] text-ink">
            {order.orderNumber}
          </h1>
          <OrderStatusBadge status={status} />
        </div>
        <p className="text-[14.5px] text-ink-soft">
          {detail.customer.name} · {detail.customer.email}
        </p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            [t('total'), `Rp ${formatIdr(order.totalIdr)}`],
            [t('createdAt'), when(order.createdAt)],
            [t('paidAt'), when(order.paidAt)],
            [t('eta'), when(order.estimatedCompletionAt)],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5">
              <dt className="text-[12px] font-semibold text-ink-soft">{label}</dt>
              <dd className="font-mono text-[14px] text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      {detail.paidAfterCancel && (
        <p
          role="alert"
          data-squircle={14}
          className="sq-tile flex items-start gap-3 border border-fail/30 bg-fail/5 p-4 text-[14px] font-medium text-fail"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          {t('paidAfterCancel')}
        </p>
      )}

      <section
        data-squircle={28}
        aria-labelledby="next-step-title"
        className="sq-panel surface-glacier flex flex-col gap-4 border border-glacier-border p-5 sm:p-6"
      >
        <h2 id="next-step-title" className="text-[16px] font-extrabold font-stretch-[110%] text-ink">
          {t('nextStep.title')}
        </h2>

        {(status === 'paid' || status === 'queued' || status === 'printing') && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-[14.5px] text-glacier-ink">
              <Factory className="size-5 shrink-0" aria-hidden="true" />
              {t('nextStep.inProduction')}
            </p>
            <Button variant="secondary" tone="glacier" href="/admin/production">
              {t('nextStep.openQueue')}
            </Button>
          </div>
        )}

        {canUpdate && steps.includes('qc_pass') && (
          <div className="flex flex-col gap-3">
            <p className="text-[14.5px] text-glacier-ink">{t('nextStep.qcHint')}</p>
            <Button
              variant="primary"
              size="lg"
              loading={busy}
              onClick={() => void run(`${base}/steps`, { step: 'qc_pass' })}
              className="w-full sm:w-fit"
            >
              <PackageCheck aria-hidden="true" />
              {t('nextStep.qcPass')}
            </Button>
          </div>
        )}

        {canUpdate && steps.includes('ship') && (
          <form onSubmit={onShip} className="flex flex-col gap-3" aria-labelledby="next-step-title">
            <TextField
              id="awb"
              name="awb"
              label={t('nextStep.awbLabel')}
              hint={t('nextStep.awbHint')}
              required
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="send"
              defaultValue={detail.shipment?.awbNumber ?? ''}
            />
            <Button variant="primary" size="lg" type="submit" loading={busy} className="w-full sm:w-fit">
              <Truck aria-hidden="true" />
              {t('nextStep.ship')}
            </Button>
          </form>
        )}

        {canUpdate && steps.includes('complete') && (
          <div className="flex flex-col gap-3">
            <p className="text-[14.5px] text-glacier-ink">
              {t('nextStep.shippedWith', { awb: detail.shipment?.awbNumber ?? '—' })}
            </p>
            <Button
              variant="primary"
              size="lg"
              loading={busy}
              onClick={() => void run(`${base}/steps`, { step: 'complete' })}
              className="w-full sm:w-fit"
            >
              {t('nextStep.complete')}
            </Button>
          </div>
        )}

        {status === 'completed' && <p className="text-[14.5px] text-glacier-ink">{t('nextStep.done')}</p>}
        {status === 'cancelled' && (
          <p className="text-[14.5px] text-glacier-ink">
            {detail.refundableIdr > 0
              ? t('nextStep.refundOutstanding', { amount: formatIdr(detail.refundableIdr) })
              : t('nextStep.cancelled')}
          </p>
        )}
        {status === 'awaiting_payment' && (
          <p className="text-[14.5px] text-glacier-ink">{t('nextStep.awaiting')}</p>
        )}

        {error && !sheet && (
          <p role="alert" className="text-[14px] font-medium text-fail">
            {error}
          </p>
        )}

        {(canCancel || canRecordRefund) && (
          <div className="flex flex-wrap gap-2 border-t border-ink/10 pt-4">
            {canRecordRefund && (
              <Button variant="secondary" tone="glacier" onClick={() => setSheet('refund')}>
                {t('refund.open')}
              </Button>
            )}
            {canCancel && (
              <Button variant="ghost" tone="glacier" onClick={() => setSheet('cancel')}>
                {t('cancel.open')}
              </Button>
            )}
          </div>
        )}
      </section>

      <Panel title={t('itemsTitle', { count: detail.items.length })}>
        <ul className="flex flex-col divide-y divide-line">
          {detail.items.map((item) => (
            <li key={item.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-ink">{item.title}</p>
                  <p className="text-[13px] text-ink-soft">
                    {t(`itemType.${item.itemType}`)} · {t('qty', { qty: item.quantity })}
                    {item.presetName ? ` · ${item.presetName}` : ''}
                    {item.isPriceOverridden ? ` · ${t('overridden')}` : ''}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[14px] font-semibold text-ink">
                  Rp {formatIdr(item.lockedLineTotalIdr)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-ink-soft">
                {item.slots.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5" aria-label={t('slots')}>
                    {item.slots.map((s) => (
                      <li
                        key={s.slot}
                        data-squircle={8}
                        className="sq-badge inline-flex h-7 items-center gap-1.5 border border-line bg-paper pr-2 pl-1"
                      >
                        <span
                          data-squircle={7}
                          className="sq-swatch size-5 border border-ink/10"
                          style={{ backgroundColor: s.filament?.colorHex ?? undefined }}
                          aria-hidden="true"
                        />
                        <span className="font-mono text-[11.5px] text-ink">
                          {item.slots.length > 1 ? `${s.slot} · ` : ''}
                          {s.filament?.colorName ?? '—'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <span className="font-mono">
                  {format.number(item.estimatedWeightG, { maximumFractionDigits: 1 })} g ·{' '}
                  {hours(item.estimatedTimeSeconds)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={t('production')}>
          {detail.jobs.length === 0 ? (
            <p className="text-[14px] text-ink-soft">{t('noJobs')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {detail.jobs.map((job) => {
                const item = detail.items.find((i) => i.id === job.orderItemId);
                return (
                  <li
                    key={job.id}
                    data-squircle={12}
                    className="sq-control flex flex-col gap-1 border border-line bg-paper px-3 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[14px] font-semibold text-ink">
                        {item?.title ?? '—'} · {t('attempt', { n: job.attemptNumber })}
                      </span>
                      <span className="font-mono text-[12px] text-ink-soft">
                        {t(`jobStatus.${job.status}`)}
                      </span>
                    </div>
                    {job.actualWeightG !== null && job.actualTimeSeconds !== null && (
                      <span className="font-mono text-[12.5px] text-ink-soft">
                        {t('actual', {
                          weight: format.number(job.actualWeightG, { maximumFractionDigits: 1 }),
                          time: hours(job.actualTimeSeconds),
                        })}
                      </span>
                    )}
                    {job.failureReason && (
                      <span className="text-[12.5px] text-fail">{job.failureReason}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title={t('paymentShipping')}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
            <dt className="text-ink-soft">{t('payment')}</dt>
            <dd className="text-ink">
              {detail.payment
                ? `${detail.payment.paymentMethod ?? '—'} · ${t(`paymentStatus.${detail.payment.status}`)}`
                : '—'}
            </dd>
            <dt className="text-ink-soft">{t('courier')}</dt>
            <dd className="text-ink">J&amp;T {detail.shipment?.serviceCode ?? ''}</dd>
            <dt className="text-ink-soft">{t('awb')}</dt>
            <dd className="font-mono text-ink">{detail.shipment?.awbNumber ?? '—'}</dd>
            <dt className="text-ink-soft">{t('shippingCost')}</dt>
            <dd className="font-mono text-ink">Rp {formatIdr(order.shippingCostIdr)}</dd>
          </dl>
          {detail.refunds.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <h3 className="text-[13px] font-semibold text-ink-soft">{t('refund.list')}</h3>
              <ul className="flex flex-col gap-1.5">
                {detail.refunds.map((r) => (
                  <li key={r.id} className="flex items-baseline justify-between gap-3 text-[13.5px]">
                    <span className="min-w-0 truncate text-ink">{r.reason || r.note}</span>
                    <span className="shrink-0 font-mono text-ink">
                      Rp {formatIdr(r.amountIdr)} ·{' '}
                      {format.dateTime(new Date(r.refundedAt), {
                        dateStyle: 'medium',
                        timeZone: 'Asia/Jakarta',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
      </div>

      {detail.shipment?.awbNumber && (status === 'shipped' || showTrackingHistory) && (
        <section
          data-squircle={28}
          aria-labelledby="tracking-title"
          className="sq-panel flex flex-col gap-4 border border-line bg-raised p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2
                id="tracking-title"
                className="text-[16px] font-extrabold font-stretch-[110%] tracking-[-0.01em] text-ink"
              >
                {t('trackingTitle')}
              </h2>
              {status === 'shipped' && detail.shipment.trackingStale && (
                <span
                  data-squircle={8}
                  title={t('trackingStaleHint')}
                  className="sq-badge inline-flex h-6 items-center border border-fail/30 bg-fail/10 px-2 text-[12px] font-semibold text-fail"
                >
                  {t('trackingStale')}
                </span>
              )}
            </div>
            {status === 'shipped' && canUpdate && (
              <Button variant="secondary" loading={trackingBusy} onClick={() => void refreshTracking()}>
                <RefreshCw aria-hidden="true" />
                {t('trackingRefresh')}
              </Button>
            )}
          </div>

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-0.5">
              <dt className="text-[12px] font-semibold text-ink-soft">{t('trackingLastStatus')}</dt>
              <dd className="text-[14.5px] font-semibold text-ink">
                {detail.shipment.trackingStatus ?? t('trackingNone')}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-[12px] font-semibold text-ink-soft">{t('awb')}</dt>
              <dd className="font-mono text-[14px] break-all text-ink">{detail.shipment.awbNumber}</dd>
            </div>
          </dl>

          <p className="text-[12.5px] text-ink-soft">
            {detail.shipment.trackingCheckedAt
              ? t('trackingCheckedAt', { when: when(detail.shipment.trackingCheckedAt) })
              : t('trackingNeverChecked')}
          </p>

          {trackingQueued && (
            <p role="status" className="text-[14px] font-medium text-ok-ink">
              {t('trackingQueued')}
            </p>
          )}
          {trackingError && (
            <p role="alert" className="text-[14px] font-medium text-fail">
              {trackingError}
            </p>
          )}

          {detail.shipment.trackingHistory.length > 0 && (
            <ol className="flex flex-col gap-2 border-t border-line pt-3">
              {[...detail.shipment.trackingHistory]
                .sort((a, b) => b.at.localeCompare(a.at))
                .map((e) => (
                  <li
                    // Courier lines carry no id; time + text + city identify one.
                    key={`${e.at}|${e.description}|${e.city}`}
                    data-testid="tracking-event"
                    className="grid grid-cols-[auto_1fr] gap-x-3 text-[13.5px]"
                  >
                    <span className="font-mono text-[12px] text-ink-soft">{e.at}</span>
                    <span className="text-ink">
                      {e.description}
                      {e.city ? <span className="text-ink-soft"> · {e.city}</span> : null}
                    </span>
                  </li>
                ))}
            </ol>
          )}
        </section>
      )}

      <Panel title={t('historyTitle')}>
        <ol className="flex flex-col gap-2.5">
          {detail.history.map((h) => (
            <li key={h.id} className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 text-[13.5px]">
              <span className="font-mono text-[12px] text-ink-soft">{when(h.at)}</span>
              <span className="text-ink">
                {t.has(`history.${h.action.replace('.', '_')}`)
                  ? t(`history.${h.action.replace('.', '_')}` as never)
                  : h.action}
                {historyTarget(h.payload) && (
                  <span className="text-ink-soft"> → {tStatus(historyTarget(h.payload) as OrderStatus)}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      </Panel>

      <AdminSheet
        open={sheet === 'cancel'}
        title={t('cancel.title')}
        subtitle={order.orderNumber}
        onClose={() => {
          setSheet(null);
          setError(null);
        }}
      >
        <form onSubmit={onCancel} className="flex flex-col gap-4">
          <p className="text-[14px] text-ink-soft">{paid ? t('cancel.paidHint') : t('cancel.unpaidHint')}</p>
          <TextAreaField
            id="cancel-reason"
            name="reason"
            label={t('cancel.reason')}
            required
            maxLength={500}
          />
          {error && (
            <p role="alert" className="text-[14px] font-medium text-fail">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" autoFocus onClick={() => setSheet(null)}>
              {t('cancel.keep')}
            </Button>
            <Button variant="primary" type="submit" loading={busy}>
              {t('cancel.confirm')}
            </Button>
          </div>
        </form>
      </AdminSheet>

      <AdminSheet
        open={sheet === 'refund'}
        title={t('refund.title')}
        subtitle={t('refund.remaining', { amount: formatIdr(detail.refundableIdr) })}
        onClose={() => {
          setSheet(null);
          setError(null);
        }}
      >
        <form onSubmit={onRefund} className="flex flex-col gap-4">
          <NumberField
            id="refund-amount"
            name="amount"
            label={t('refund.amount')}
            unit="Rp"
            required
            defaultValue={String(detail.refundableIdr)}
            autoFocus
          />
          <TextField
            id="refund-date"
            name="transferDate"
            type="date"
            label={t('refund.date')}
            required
            max={jakartaToday()}
            defaultValue={jakartaToday()}
          />
          <TextAreaField
            id="refund-reason"
            name="reason"
            label={t('refund.reason')}
            required
            maxLength={500}
          />
          <TextField
            id="refund-reference"
            name="reference"
            label={t('refund.reference')}
            autoComplete="off"
            spellCheck={false}
          />
          <TextAreaField id="refund-note" name="note" label={t('refund.note')} maxLength={1000} />
          {error && (
            <p role="alert" className="text-[14px] font-medium text-fail">
              {error}
            </p>
          )}
          <Button variant="primary" size="lg" type="submit" loading={busy} className="w-full">
            {t('refund.confirm')}
          </Button>
        </form>
      </AdminSheet>
    </>
  );
}
