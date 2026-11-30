import { ArrowRight, Package, Truck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button.tsx';
import { Link } from '@/i18n/navigation.ts';
import { getDb, getSession } from '@/lib/auth/server.ts';
import { formatIdr } from '@/lib/library-format.ts';
import { type PageProps, pageLocale } from '@/lib/page-params.ts';
import { listCustomerOrders } from '@/lib/server/orders.ts';

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'track' });
  return { title: `${t('title')} · Taktils` };
}

export default async function TrackOrdersPage({ params }: PageProps) {
  const locale = await pageLocale(params);
  const t = await getTranslations('track');
  const orderT = await getTranslations('order');
  const session = await getSession();

  const signedInCustomer = Boolean(session && !session.user.isAnonymous);
  const orders = signedInCustomer && session ? await listCustomerOrders(getDb(), session.user.id) : [];

  return (
    <main id="main" className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-8 pb-20 sm:px-10">
      <header className="border-b border-line pb-5">
        <h1 className="display text-[32px] leading-tight text-ink sm:text-[40px]">{t('title')}</h1>
        <p className="mt-1.5 text-[15px] text-ink-soft">{t('lede')}</p>
      </header>

      {!signedInCustomer ? (
        <section
          data-squircle={28}
          className="sq-panel flex flex-col items-start gap-4 border border-line bg-raised p-6 shadow-card sm:p-8"
        >
          <Package className="size-7 text-glacier-ink" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <h2 className="text-[20px] font-bold text-ink">{t('signInTitle')}</h2>
            <p className="max-w-lg text-[14.5px] text-ink-soft">{t('signInBody')}</p>
          </div>
          <Button variant="primary" size="lg" href={{ pathname: '/masuk', query: { next: '/lacak' } }}>
            {t('signInCta')}
          </Button>
        </section>
      ) : orders.length === 0 ? (
        <section
          data-squircle={28}
          className="sq-panel flex flex-col items-start gap-4 border border-line bg-raised p-6 shadow-card sm:p-8"
        >
          <Package className="size-7 text-glacier-ink" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <h2 className="text-[20px] font-bold text-ink">{t('emptyTitle')}</h2>
            <p className="max-w-lg text-[14.5px] text-ink-soft">{t('emptyBody')}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" size="md" href="/library">
              {t('browseLibrary')}
            </Button>
            <Button variant="secondary" size="md" href="/unggah">
              {t('uploadModel')}
            </Button>
          </div>
        </section>
      ) : (
        <ul className="flex flex-col gap-4">
          {orders.map((order) => (
            <li
              key={order.id}
              data-squircle={28}
              className="sq-panel flex flex-col gap-4 border border-line bg-raised p-5 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-6"
            >
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[16px] font-extrabold text-ink">{order.orderNumber}</span>
                  <span
                    data-squircle={8}
                    className="sq-badge border border-line bg-glacier px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-glacier-ink"
                  >
                    {orderT(`status.${order.status}`)}
                  </span>
                </div>
                <p className="truncate text-[14px] text-ink-soft">
                  {order.items.map((i) => `${i.title} (${i.quantity}x)`).join(' · ')}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[12.5px] text-ink-soft">
                  <span>
                    {new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
                      dateStyle: 'medium',
                      timeZone: 'Asia/Jakarta',
                    }).format(order.createdAt)}
                  </span>
                  {order.shipment?.awbNumber && (
                    <span className="inline-flex items-center gap-1 text-ink">
                      <Truck className="size-3.5" aria-hidden="true" />
                      {order.shipment.awbNumber}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 sm:justify-end sm:gap-4">
                <span className="whitespace-nowrap font-mono text-[16px] font-extrabold text-ink">
                  Rp {formatIdr(order.totalIdr)}
                </span>
                <Link
                  href={{
                    pathname: '/pesanan/[orderNumber]',
                    params: { orderNumber: order.orderNumber },
                  }}
                  data-squircle={12}
                  className="sq-control inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border border-line-strong bg-paper px-3.5 text-[13.5px] font-semibold text-ink transition hover:border-glacier-deep hover:bg-glacier"
                >
                  <span>{t('openDetail')}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
