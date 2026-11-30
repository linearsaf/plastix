import { getTranslations } from 'next-intl/server';
import { UploadWorkspace } from '@/components/workspace/upload-workspace.tsx';
import { type PageProps, pageLocale } from '@/lib/page-params.ts';

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'workspace' });
  return { title: `${t('title')} · Taktils`, description: t('lede') };
}

export default async function Page({ params }: PageProps) {
  await pageLocale(params);
  return (
    <main id="main">
      <UploadWorkspace />
    </main>
  );
}
