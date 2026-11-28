import { getTranslations } from 'next-intl/server';
import { PlaceholderPage } from '@/components/shell/placeholder-page.tsx';
import { type PageProps, pageLocale } from '@/lib/page-params.ts';

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'placeholder' });
  return { title: `${t('policies.title')} · Plastix` };
}

export default async function Page({ params }: PageProps) {
  await pageLocale(params);
  return <PlaceholderPage page="policies" />;
}
