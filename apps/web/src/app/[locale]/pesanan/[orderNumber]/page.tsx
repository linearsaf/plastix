import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { OrderPaymentView } from '@/components/orders/order-payment-view.tsx';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { serializeCustomerOrder } from '@/lib/orders-types.ts';
import { pageLocale } from '@/lib/page-params.ts';
import { getCustomerOrder } from '@/lib/server/orders.ts';

type OrderPageProps = { params: Promise<{ locale: string; orderNumber: string }> };

export async function generateMetadata({ params }: OrderPageProps) {
  const { locale, orderNumber } = await params;
  const t = await getTranslations({ locale, namespace: 'order' });
  return {
    title: `${t('title', { orderNumber })} · Plastix`,
    robots: { index: false, follow: false },
  };
}

export default async function OrderDetailPage({ params }: OrderPageProps) {
  await pageLocale(params);
  const { orderNumber } = await params;
  const session = await requireSession({
    pathname: '/pesanan/[orderNumber]',
    params: { orderNumber },
  });
  const order = await getCustomerOrder(getDb(), session.user.id, orderNumber);
  if (!order) notFound();

  return (
    <main id="main" className="pb-16">
      <OrderPaymentView initialOrder={serializeCustomerOrder(order)} />
    </main>
  );
}
