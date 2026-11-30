import { can } from '@taktils/auth/roles';
import { getTranslations } from 'next-intl/server';
import { AdminOverview } from '@/components/admin/admin-overview.tsx';
import { AdminSections } from '@/components/admin/admin-sections.tsx';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import { overviewData } from '@/lib/server/admin/admin-reports.ts';
import { sliceQueueCounts } from '@/lib/server/admin/slice-queue-counts.ts';

export const dynamic = 'force-dynamic';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'admin.title');

export default async function AdminPage({ params }: PageProps) {
  await pageLocale(params);
  const { user } = await requireSession('/admin', { staff: true });
  const role = user.role ?? 'customer';
  const t = await getTranslations('admin');
  // Curators only manage the catalog; the shop-floor overview is for order staff.
  const showOverview = can(role, { order: ['read'] });
  const [overview, slicing] = showOverview
    ? await Promise.all([overviewData(getDb()), sliceQueueCounts()])
    : [null, null];
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[72rem] flex-col gap-8 px-5 pt-10 pb-20 sm:px-10 sm:pt-16"
    >
      <header className="flex flex-col gap-3">
        <h1 className="text-[clamp(30px,5vw,40px)] leading-[1.05] font-extrabold font-stretch-[112%] tracking-[-0.02em] text-ink">
          {t('title')}
        </h1>
        <p className="max-w-[40rem] text-ink-soft">{t('lede')}</p>
        <p className="text-[14.5px] text-ink">
          {t('role')}: <span className="font-semibold">{t(`roles.${role}` as never)}</span>
        </p>
      </header>
      {overview && <AdminOverview overview={overview} slicing={slicing} />}
      <AdminSections role={role} />
    </main>
  );
}
