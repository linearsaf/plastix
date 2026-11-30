'use client';

import type { OrderStatus } from '@taktils/core';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Package,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { cx } from '@/lib/cx.ts';
import { formatIdr } from '@/lib/library-format.ts';
import { type SerializedCustomerOrder, serializeCustomerOrder } from '@/lib/orders-types.ts';
import { qrToSvgPath } from '@/lib/qr-svg.ts';
import { ReorderButton } from './reorder-button.tsx';

const TRACKER_STEPS: readonly OrderStatus[] = [
  'awaiting_payment',
  'paid',
  'queued',
  'printing',
  'qc',
  'packed',
  'shipped',
  'completed',
];

function formatCountdown(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

function formatWibDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export interface OrderPaymentViewProps {
  initialOrder: SerializedCustomerOrder;
}

export function OrderPaymentView({ initialOrder }: OrderPaymentViewProps) {
  const t = useTranslations('order');
  const locale = useLocale();
  const [order, setOrder] = useState<SerializedCustomerOrder>(initialOrder);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [checking, setChecking] = useState(false);
  const [copiedVa, setCopiedVa] = useState(false);
  const [copiedAwb, setCopiedAwb] = useState(false);

  const isAwaitingPayment = order.status === 'awaiting_payment';
  const isPaidOrFurther = order.status !== 'awaiting_payment' && order.status !== 'cancelled';

  const qrData = useMemo(() => {
    const raw = order.payment?.qrString;
    if (!raw) return null;
    return qrToSvgPath(raw);
  }, [order.payment?.qrString]);

  const refreshOrder = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.orderNumber)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const body = (await res.json()) as {
        order?: Parameters<typeof serializeCustomerOrder>[0];
      };
      if (body.order) {
        setOrder(serializeCustomerOrder(body.order));
      }
    } finally {
      setChecking(false);
    }
  }, [order.orderNumber]);

  // Tick countdown once per second while awaiting payment.
  useEffect(() => {
    if (!isAwaitingPayment) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isAwaitingPayment]);

  // Poll order status every 5 seconds until paid or cancelled.
  useEffect(() => {
    if (!isAwaitingPayment) return;
    const id = setInterval(() => {
      void refreshOrder();
    }, 5000);
    return () => clearInterval(id);
  }, [isAwaitingPayment, refreshOrder]);

  async function copyVaNumber(va: string) {
    try {
      await navigator.clipboard.writeText(va);
      setCopiedVa(true);
      setTimeout(() => setCopiedVa(false), 2000);
    } catch {
      // Ignore clipboard denials in non-secure test environments.
    }
  }

  async function copyAwb(awb: string) {
    try {
      await navigator.clipboard.writeText(awb);
      setCopiedAwb(true);
      setTimeout(() => setCopiedAwb(false), 2000);
    } catch {
      // Ignore clipboard denials in non-secure test environments.
    }
  }

  const remainingMs = Math.max(0, new Date(order.paymentExpiresAt).getTime() - nowMs);
  const activeStepIndex = TRACKER_STEPS.indexOf(order.status);
  const addr = order.shippingAddressSnapshotJson;
  const hasExternalPaymentUrl =
    Boolean(order.payment?.paymentUrl) &&
    order.payment?.paymentUrl?.startsWith('http') &&
    !order.payment.paymentUrl.includes(`/pesanan/${order.orderNumber}`) &&
    !order.payment.paymentUrl.includes(`/orders/${order.orderNumber}`);

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-8 sm:px-10">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="display text-[26px] leading-tight text-ink sm:text-[36px]">
              {t('title', { orderNumber: order.orderNumber })}
            </h1>
            <span
              data-testid="order-status-badge"
              data-squircle={10}
              className={cx(
                'sq-badge border px-3 py-1 font-mono text-[12px] font-semibold',
                order.status === 'cancelled'
                  ? 'border-fail/30 bg-fail/10 text-fail'
                  : isPaidOrFurther
                    ? 'border-ok/30 bg-ok/10 text-ok'
                    : 'border-glacier-deep bg-glacier text-glacier-ink',
              )}
            >
              {t(`status.${order.status}`)}
            </span>
          </div>
          <p className="font-mono text-[13px] text-ink-soft">
            {t('createdAt', { date: formatWibDate(order.createdAt, locale) })}
            {order.estimatedCompletionAt
              ? ` · ${t('etaLabel', { date: order.estimatedCompletionAt.slice(0, 10) })}`
              : ''}
          </p>
        </div>

        {order.status === 'completed' && <ReorderButton orderNumber={order.orderNumber} />}
        {isPaidOrFurther && (
          <a
            href={`/api/orders/${encodeURIComponent(order.orderNumber)}/invoice`}
            data-squircle={12}
            className="sq-control inline-flex h-10 items-center gap-2 border border-line-strong bg-raised px-4 text-[14px] font-semibold text-ink transition hover:border-glacier-deep hover:shadow-pop"
          >
            <Download className="size-4" aria-hidden="true" />
            <span>{t('downloadInvoice')}</span>
          </a>
        )}
      </div>

      {/* Status banners & Duitku payment box */}
      {isAwaitingPayment ? (
        <section
          data-squircle={28}
          className="sq-panel surface-glacier grid gap-6 p-5 shadow-card sm:p-6 lg:grid-cols-[auto_1fr]"
        >
          {qrData && (
            <div className="flex flex-col items-center gap-2.5">
              <div data-squircle={16} className="sq-group border border-ink/10 bg-raised p-4 shadow-pop">
                <svg
                  data-testid="payment-qr-svg"
                  viewBox={`0 0 ${qrData.size + 2} ${qrData.size + 2}`}
                  className="size-48 sm:size-56"
                  shapeRendering="crispEdges"
                  role="img"
                  aria-label="QRIS"
                >
                  <path d={qrData.path} transform="translate(1, 1)" className="fill-ink" />
                </svg>
              </div>
              <p className="max-w-56 text-center text-[12.5px] font-medium text-glacier-ink">
                {t('payment.qrisHint')}
              </p>
            </div>
          )}

          <div className="flex min-w-0 flex-col justify-between gap-4">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-stretch-[110%] text-[19px] font-extrabold tracking-[-0.01em] text-ink">
                  {t('payment.title')}
                </h2>
                <div
                  data-squircle={10}
                  className="sq-mark flex items-center gap-2 border border-ink/10 bg-raised/85 px-3 py-1.5 font-mono text-[13px] font-bold text-ink tabular"
                >
                  <Clock className="size-4 text-glacier-ink" aria-hidden="true" />
                  <span>
                    {remainingMs > 0
                      ? `${t('payment.expiresIn')}: ${formatCountdown(remainingMs)}`
                      : t('payment.expired')}
                  </span>
                </div>
              </div>

              {order.payment?.vaNumber && (
                <div
                  data-squircle={14}
                  className="sq-tile flex flex-wrap items-center justify-between gap-3 border border-ink/10 bg-raised/85 px-4 py-3"
                >
                  <div className="flex flex-col">
                    <span className="text-[12px] font-medium text-ink-soft">{t('payment.vaLabel')}</span>
                    <span className="font-mono text-[20px] font-bold tracking-wider text-ink tabular">
                      {order.payment.vaNumber}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => copyVaNumber(order.payment?.vaNumber ?? '')}
                  >
                    {copiedVa ? (
                      <>
                        <Check className="size-4 text-ok" aria-hidden="true" />
                        <span>{t('payment.copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-4" aria-hidden="true" />
                        <span>{t('payment.copyVa')}</span>
                      </>
                    )}
                  </Button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  tone="glacier"
                  size="md"
                  loading={checking}
                  onClick={() => void refreshOrder()}
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  <span>{checking ? t('checking') : t('checkStatus')}</span>
                </Button>

                {hasExternalPaymentUrl && order.payment?.paymentUrl && (
                  <a
                    href={order.payment.paymentUrl}
                    target="_blank"
                    rel="noreferrer"
                    data-squircle={12}
                    className="sq-control gloss sweep inline-flex h-10 items-center gap-2 border border-transparent bg-racing px-4 text-[14px] font-semibold text-raised shadow-cta-red hover:bg-racing-hover"
                  >
                    <span>{t('payment.openDuitku')}</span>
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>

            <p className="text-[13px] text-glacier-ink">{t('payment.pollingHint')}</p>
          </div>
        </section>
      ) : order.status === 'cancelled' ? (
        <div
          data-squircle={14}
          className="sq-tile flex items-center gap-3 border border-fail/30 bg-fail/5 p-4 text-[14.5px] font-medium text-fail"
        >
          <XCircle className="size-5 shrink-0" aria-hidden="true" />
          <span>{t('payment.cancelledBanner')}</span>
        </div>
      ) : (
        <div
          data-squircle={14}
          className="sq-tile flex items-center gap-3 border border-ok/30 bg-ok/5 p-4 text-[14.5px] font-medium text-ok-ink"
        >
          <CheckCircle2 className="size-5 shrink-0 text-ok" aria-hidden="true" />
          <span>
            {order.status === 'completed'
              ? t('payment.completedBanner')
              : order.status === 'shipped'
                ? t('payment.shippedBanner', { awb: order.shipment?.awbNumber ?? '—' })
                : order.status === 'printing' || order.status === 'qc' || order.status === 'packed'
                  ? t('payment.productionBanner')
                  : t('payment.paidBanner')}
          </span>
        </div>
      )}

      {/* 8-step order progress tracker */}
      {order.status !== 'cancelled' && (
        <section
          data-squircle={28}
          className="sq-panel flex flex-col gap-4 border border-line bg-raised p-5 shadow-card sm:p-6"
        >
          <h2 className="font-stretch-[110%] text-[17px] font-extrabold tracking-[-0.01em] text-ink">
            {t('tracker.title')}
          </h2>
          <ol className="grid gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
            {TRACKER_STEPS.map((step, index) => {
              const reached = activeStepIndex >= index;
              const current = activeStepIndex === index;
              return (
                <li
                  key={step}
                  data-squircle={12}
                  className={cx(
                    'sq-control flex items-center gap-2 border px-3 py-2.5 text-[12.5px] font-medium',
                    current
                      ? 'border-glacier-deep bg-glacier/25 font-bold text-ink'
                      : reached
                        ? 'border-ok/30 bg-ok/10 text-ok-ink'
                        : 'border-line bg-paper text-ink-muted',
                  )}
                >
                  <span
                    className={cx(
                      'size-2 shrink-0 rounded-full',
                      current ? 'bg-glacier-ink' : reached ? 'bg-ok' : 'bg-line-strong',
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">{t(`status.${step}`)}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Items + Shipping */}
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem] lg:items-start">
        <section
          data-squircle={28}
          className="sq-panel flex flex-col gap-4 border border-line bg-raised p-5 shadow-card sm:p-6"
        >
          <div className="flex items-center gap-2.5">
            <Package className="size-5 text-glacier-ink" aria-hidden="true" />
            <h2 className="font-stretch-[110%] text-[17px] font-extrabold tracking-[-0.01em] text-ink">
              {t('items.title')}
            </h2>
          </div>

          <ul className="divide-y divide-line">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-4 py-3 first:pt-0">
                <div className="min-w-0">
                  <p className="truncate text-[14.5px] font-semibold text-ink">{item.title}</p>
                  <p className="text-[12.5px] text-ink-soft">
                    {t('items.qty', { qty: item.quantity })}
                    {item.pricingSnapshotJson?.materialName
                      ? ` · ${item.pricingSnapshotJson.materialName}`
                      : ''}
                    {item.pricingSnapshotJson?.presetName ? ` · ${item.pricingSnapshotJson.presetName}` : ''}
                    {item.pricingSnapshotJson?.filamentName
                      ? ` · ${item.pricingSnapshotJson.filamentName}`
                      : ''}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[14px] font-bold text-ink tabular whitespace-nowrap [word-spacing:-0.3em]">
                  Rp {formatIdr(item.lockedLineTotalIdr)}
                </span>
              </li>
            ))}
          </ul>

          <dl className="flex flex-col gap-1.5 border-t border-line pt-3 text-[14px]">
            <div className="flex justify-between text-ink-soft">
              <dt>{t('items.subtotal')}</dt>
              <dd className="font-mono text-ink tabular [word-spacing:-0.3em]">
                Rp {formatIdr(order.subtotalIdr)}
              </dd>
            </div>
            <div className="flex justify-between text-ink-soft">
              <dt>{t('items.shipping')}</dt>
              <dd className="font-mono text-ink tabular [word-spacing:-0.3em]">
                Rp {formatIdr(order.shippingCostIdr)}
              </dd>
            </div>
            <div className="mt-1 flex justify-between border-t border-line pt-2 text-[16px] font-bold text-ink">
              <dt>{t('items.total')}</dt>
              <dd className="font-mono tabular [word-spacing:-0.3em]">Rp {formatIdr(order.totalIdr)}</dd>
            </div>
          </dl>
        </section>

        <section
          data-squircle={28}
          className="sq-panel flex flex-col gap-3 border border-line bg-raised p-5 shadow-card sm:p-6"
        >
          <div className="flex items-center gap-2.5">
            <Truck className="size-5 text-glacier-ink" aria-hidden="true" />
            <h2 className="font-stretch-[110%] text-[17px] font-extrabold tracking-[-0.01em] text-ink">
              {t('shipping.title')}
            </h2>
          </div>

          <div className="text-[14px] text-ink">
            <p className="font-semibold">{addr.recipientName}</p>
            <p className="font-mono text-[12.5px] text-ink-soft tabular">{addr.phone}</p>
            <p className="mt-1 text-ink-soft">
              {addr.street}, {addr.districtName}, {addr.cityName}, {addr.provinceName} {addr.postalCode ?? ''}
            </p>
          </div>

          {order.shipment && (
            <div className="flex flex-col gap-1 border-t border-line pt-3 text-[13px] text-ink-soft">
              <p className="font-semibold text-ink">
                {t('shipping.service', {
                  courier: order.shipment.courier.toUpperCase(),
                  service: order.shipment.serviceCode ?? '-',
                })}
              </p>
              <p className="font-mono text-[12px] tabular">
                {t('shipping.weights', {
                  actual: order.shipment.weightGrams,
                  volumetric: order.shipment.volumetricWeightGrams,
                })}
              </p>
              <div
                data-squircle={12}
                className="sq-control mt-2 flex items-center justify-between gap-3 border border-line bg-paper px-3 py-2"
              >
                <div className="min-w-0">
                  <span className="block text-[11.5px] font-medium text-ink-soft">{t('shipping.awb')}</span>
                  <span className="font-mono text-[14px] font-bold break-all text-ink">
                    {order.shipment.awbNumber ?? t('shipping.awbPending')}
                  </span>
                </div>
                {order.shipment.awbNumber && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => void copyAwb(order.shipment?.awbNumber ?? '')}
                  >
                    {copiedAwb ? (
                      <>
                        <Check className="size-4 text-ok" aria-hidden="true" />
                        <span>{t('shipping.awbCopied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-4" aria-hidden="true" />
                        <span>{t('shipping.copyAwb')}</span>
                      </>
                    )}
                  </Button>
                )}
              </div>
              {order.shipment.awbNumber && (
                <div className="mt-2 flex flex-col gap-2">
                  {order.shipment.trackingStatus && (
                    <div className="flex flex-col">
                      <span className="text-[11.5px] font-medium text-ink-soft">
                        {t('tracking.lastStatus')}
                      </span>
                      <span className="text-[14px] font-semibold text-ink">
                        {order.shipment.trackingStatus}
                      </span>
                    </div>
                  )}
                  <a
                    href="https://jet.co.id/track"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 w-fit items-center gap-1.5 text-[13.5px] font-semibold text-glacier-ink underline underline-offset-2 hover:text-ink"
                  >
                    <span>{t('shipping.trackOnJnt')}</span>
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </a>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
