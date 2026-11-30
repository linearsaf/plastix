import type { OrderStatus } from '@taktils/core';
import { useTranslations } from 'next-intl';
import { cx } from '@/lib/cx.ts';

const TONE: Record<OrderStatus, string> = {
  awaiting_payment: 'border-line bg-paper text-ink-soft',
  paid: 'border-glacier-border bg-glacier/25 text-glacier-ink',
  queued: 'border-glacier-border bg-glacier/25 text-glacier-ink',
  printing: 'border-glacier-deep bg-glacier/45 text-glacier-ink',
  qc: 'border-ok/30 bg-ok/10 text-ok-ink',
  packed: 'border-ok/30 bg-ok/10 text-ok-ink',
  shipped: 'border-ok/30 bg-ok/10 text-ok-ink',
  completed: 'border-ok/40 bg-ok/15 text-ok-ink',
  cancelled: 'border-fail/30 bg-fail/10 text-fail',
};

/** The customer-facing status label (`order.status.*`), coloured by stage. */
export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const t = useTranslations('order.status');
  return (
    <span
      data-squircle={8}
      className={cx(
        'sq-badge inline-flex h-6 items-center border px-2 text-[12px] font-semibold whitespace-nowrap',
        TONE[status],
        className,
      )}
    >
      {t(status)}
    </span>
  );
}
