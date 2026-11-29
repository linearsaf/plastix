import { getTranslations } from 'next-intl/server';
import { AdminPageHeader } from '@/components/admin/admin-page-header.tsx';
import { PrintersPanel } from '@/components/admin/printers-panel.tsx';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import { serialize } from '@/lib/serialize.ts';
import { listPrinters } from '@/lib/server/admin/admin-shop.ts';

export const dynamic = 'force-dynamic';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'adminPrinters.title');

export default async function AdminPrintersPage({ params }: PageProps) {
  await pageLocale(params);
  await requireSession('/admin/printers', { staff: true, permission: { printer: ['write'] } });
  const t = await getTranslations('adminPrinters');
  const printers = await listPrinters(getDb());
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[64rem] flex-col gap-6 px-4 pt-6 pb-24 sm:px-10 sm:pt-10"
    >
      <AdminPageHeader back={t('back')} title={t('title')} lede={t('lede')} />
      <PrintersPanel printers={serialize(printers)} />
    </main>
  );
}
