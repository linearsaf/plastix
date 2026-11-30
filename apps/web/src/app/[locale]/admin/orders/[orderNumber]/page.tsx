import { can } from '@plastix/auth/roles';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AdminOrderPanel } from '@/components/admin/admin-order-panel.tsx';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { pageLocale } from '@/lib/page-params.ts';
import { serialize } from '@/lib/serialize.ts';
import { getAdminOrder } from '@/lib/server/admin/admin-orders.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string; orderNumber: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale, orderNumber } = await params;
  const t = await getTranslations({ locale, namespace: 'adminOrders' });
  return { title: `${t('detailTitle', { orderNumber })} · Taktils`, robots: { index: false, follow: false } };
}

export default async function AdminOrderPage({ params }: Props) {
  await pageLocale(params);
  const { orderNumber } = await params;
  const session = await requireSession(
    { pathname: '/admin/orders/[orderNumber]', params: { orderNumber } },
    { staff: true, permission: { order: ['read'] } },
  );
  const detail = await getAdminOrder(getDb(), orderNumber);
  if (!detail) notFound();
  const role = session.user.role;

  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[64rem] flex-col gap-5 px-4 pt-6 pb-24 sm:px-10 sm:pt-10"
    >
      <AdminOrderPanel
        detail={serialize(detail)}
        canUpdate={can(role, { order: ['update'] })}
        canRefund={can(role, { refund: ['write'] })}
      />
    </main>
  );
}
