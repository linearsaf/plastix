import { can } from '@taktils/auth/roles';
import { getTranslations } from 'next-intl/server';
import { AdminPageHeader } from '@/components/admin/admin-page-header.tsx';
import { MaterialsPanel } from '@/components/admin/materials-panel.tsx';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import { serialize } from '@/lib/serialize.ts';
import { listMaterials } from '@/lib/server/admin/admin-shop.ts';

export const dynamic = 'force-dynamic';

export const generateMetadata = ({ params }: PageProps) =>
  privatePageMetadata(params, 'adminMaterials.title');

export default async function AdminMaterialsPage({ params }: PageProps) {
  await pageLocale(params);
  const session = await requireSession('/admin/materials', { staff: true, permission: { stock: ['write'] } });
  const t = await getTranslations('adminMaterials');
  const materials = await listMaterials(getDb());
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[72rem] flex-col gap-6 px-4 pt-6 pb-24 sm:px-10 sm:pt-10"
    >
      <AdminPageHeader back={t('back')} title={t('title')} lede={t('lede')} />
      <MaterialsPanel
        materials={serialize(materials)}
        canEdit={can(session.user.role, { settings: ['write'] })}
      />
    </main>
  );
}
