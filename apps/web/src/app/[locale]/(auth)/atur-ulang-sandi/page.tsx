import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell.tsx';
import { ResetForm } from '@/components/auth/reset-form.tsx';
import { one, type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'auth.reset.title');

export default async function ResetPage({ params, searchParams }: PageProps) {
  await pageLocale(params);
  const query = await searchParams;
  const t = await getTranslations('auth.reset');
  return (
    <AuthShell title={t('title')} lede={t('lede')}>
      <ResetForm token={one(query.token)} error={one(query.error)} />
    </AuthShell>
  );
}
