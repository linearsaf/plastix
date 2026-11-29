import type { OrderStatus } from '@plastix/core';
import { ChevronRight, Search } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import { OrderStatusBadge } from '@/components/admin/order-status-badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { focusRing } from '@/components/ui/tone.ts';
import { Link } from '@/i18n/navigation.ts';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { cx } from '@/lib/cx.ts';
import { formatIdr } from '@/lib/library-format.ts';
import { one, type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import { listAdminOrders, listQuerySchema } from '@/lib/server/admin/admin-orders.ts';

export const dynamic = 'force-dynamic';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'adminOrders.title');

const FILTERS = [
  'active',
  'awaiting_payment',
  'queued',
  'printing',
  'qc',
  'packed',
  'shipped',
  'completed',
  'cancelled',
  'all',
] as const;
type Filter = (typeof FILTERS)[number];

export default async function AdminOrdersPage({ params, searchParams }: PageProps) {
  await pageLocale(params);
  await requireSession('/admin/orders', { staff: true, permission: { order: ['read'] } });
  const t = await getTranslations('adminOrders');
  const tStatus = await getTranslations('order.status');
  const format = await getFormatter();
  const search = await searchParams;

  const rawStatus = one(search.status) ?? 'active';
  const filter: Filter = (FILTERS as readonly string[]).includes(rawStatus)
    ? (rawStatus as Filter)
    : 'active';
  const q = one(search.q)?.trim() ?? '';
  const parsed = listQuerySchema.safeParse({
    status: filter === 'all' ? undefined : filter,
    q: q || undefined,
    page: one(search.page) ?? 1,
  });
  const query = parsed.success ? parsed.data : { page: 1 };
  const result = await listAdminOrders(getDb(), query);
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));

  const hrefFor = (next: { status?: Filter; page?: number }) => {
    const status = next.status ?? filter;
    const qs: Record<string, string> = {};
    if (status !== 'active') qs.status = status;
    if (q) qs.q = q;
    if (next.page && next.page > 1) qs.page = String(next.page);
    return { pathname: '/admin/orders' as const, query: qs };
  };

  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[64rem] flex-col gap-5 px-4 pt-6 pb-24 sm:px-10 sm:pt-10"
    >
      <header className="flex flex-col gap-1">
        <Link href="/admin" className="w-fit text-[13px] font-medium text-ink-soft hover:text-ink">
          {t('back')}
        </Link>
        <h1 className="text-[clamp(26px,5vw,36px)] leading-[1.05] font-extrabold font-stretch-[112%] tracking-[-0.02em] text-ink">
          {t('title')}
        </h1>
      </header>

      <search>
        <form method="get" className="flex gap-2" aria-label={t('searchLabel')}>
          {filter !== 'active' && <input type="hidden" name="status" value={filter} />}
          <label htmlFor="admin-orders-q" className="sr-only">
            {t('searchLabel')}
          </label>
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft"
              aria-hidden="true"
            />
            <input
              id="admin-orders-q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder={t('searchPlaceholder')}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              data-squircle={12}
              className={cx(
                'sq-control h-12 w-full border border-line bg-raised pr-3 pl-9 text-base text-ink placeholder:text-ink-soft',
                'hover:border-glacier-deep',
                focusRing.paper,
              )}
            />
          </div>
          <Button variant="secondary" type="submit" className="h-12">
            {t('search')}
          </Button>
        </form>
      </search>

      <nav
        aria-label={t('filterLabel')}
        className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0"
      >
        <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
          {FILTERS.map((f) => {
            const current = f === filter;
            return (
              <li key={f}>
                <Link
                  href={hrefFor({ status: f })}
                  aria-current={current ? 'page' : undefined}
                  data-squircle={12}
                  className={cx(
                    'sq-control inline-flex h-11 items-center border px-3.5 text-[14px] font-semibold whitespace-nowrap',
                    current
                      ? 'border-ink bg-ink text-raised'
                      : 'border-line bg-raised text-ink-soft hover:border-glacier-deep hover:text-ink',
                    focusRing.paper,
                  )}
                >
                  {f === 'active' || f === 'all' ? t(`filters.${f}`) : tStatus(f)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <p className="text-[13px] text-ink-soft" aria-live="polite">
        {t('count', { count: result.total })}
      </p>

      {result.items.length === 0 ? (
        <p
          data-squircle={14}
          className="sq-tile border border-dashed border-line-strong bg-raised px-4 py-10 text-center text-ink-soft"
        >
          {q ? t('emptySearch', { q }) : t('empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {result.items.map((o) => (
            <li key={o.orderNumber}>
              <Link
                href={{ pathname: '/admin/orders/[orderNumber]', params: { orderNumber: o.orderNumber } }}
                data-squircle={14}
                className={cx(
                  'sq-tile group grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 border border-line bg-raised px-4 py-3.5',
                  'transition-[border-color,box-shadow] duration-(--duration-fast) ease-out hover:border-glacier-deep hover:shadow-pop',
                  'sm:grid-cols-[12rem_1fr_auto_auto] sm:gap-x-5',
                  focusRing.paper,
                )}
              >
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono text-[14px] font-semibold text-ink">{o.orderNumber}</span>
                  {o.trackingStale && (
                    <span
                      data-squircle={8}
                      className="sq-badge inline-flex h-6 items-center border border-fail/30 bg-fail/10 px-2 text-[12px] font-semibold text-fail"
                    >
                      {t('trackingStale')}
                    </span>
                  )}
                </span>
                <OrderStatusBadge status={o.status as OrderStatus} className="justify-self-end sm:order-3" />
                <span className="min-w-0 truncate text-[14px] text-ink-soft sm:order-2">
                  {o.customerName} · {t('items', { count: o.itemCount })}
                  <span className="hidden sm:inline">
                    {' · '}
                    {format.dateTime(o.createdAt, { dateStyle: 'medium', timeZone: 'Asia/Jakarta' })}
                  </span>
                </span>
                <span className="justify-self-end font-mono text-[14px] font-semibold text-ink sm:order-4">
                  Rp {formatIdr(o.totalIdr)}
                </span>
                <span className="col-span-2 flex items-center justify-between text-[12.5px] text-ink-soft sm:hidden">
                  {format.dateTime(o.createdAt, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Jakarta',
                  })}
                  <ChevronRight className="size-4 text-ink-muted" aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label={t('pagination')} className="flex items-center justify-between gap-3">
          {query.page > 1 ? (
            <Button variant="secondary" href={hrefFor({ page: query.page - 1 })}>
              {t('prev')}
            </Button>
          ) : (
            <span />
          )}
          <span className="font-mono text-[13px] text-ink-soft">
            {query.page} / {pages}
          </span>
          {query.page < pages ? (
            <Button variant="secondary" href={hrefFor({ page: query.page + 1 })}>
              {t('next')}
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )}
    </main>
  );
}
