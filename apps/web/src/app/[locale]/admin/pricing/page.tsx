import { can } from '@plastix/auth/roles';
import { getTranslations } from 'next-intl/server';
import { AdminPageHeader } from '@/components/admin/admin-page-header.tsx';
import { PricingPanel } from '@/components/admin/pricing-panel.tsx';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import { serialize } from '@/lib/serialize.ts';
import { getShopSettings, listPricing } from '@/lib/server/admin/admin-shop.ts';

export const dynamic = 'force-dynamic';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'adminPricing.title');

export default async function AdminPricingPage({ params }: PageProps) {
  await pageLocale(params);
  const session = await requireSession('/admin/pricing', { staff: true, permission: { pricing: ['read'] } });
  const t = await getTranslations('adminPricing');
  const db = getDb();
  const [pricing, settings] = await Promise.all([listPricing(db), getShopSettings(db)]);
  const role = session.user.role;
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[64rem] flex-col gap-6 px-4 pt-6 pb-24 sm:px-10 sm:pt-10"
    >
      <AdminPageHeader back={t('back')} title={t('title')} lede={t('lede')} />
      <PricingPanel
        pricing={serialize(pricing)}
        settings={serialize(settings)}
        canEditPricing={can(role, { pricing: ['write'] })}
        canEditSettings={can(role, { settings: ['write'] })}
      />
    </main>
  );
}
