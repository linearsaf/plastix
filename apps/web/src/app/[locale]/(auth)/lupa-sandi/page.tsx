import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell.tsx';
import { ForgotForm } from '@/components/auth/forgot-form.tsx';
import { type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'auth.forgot.title');

export default async function ForgotPage({ params }: PageProps) {
  await pageLocale(params);
  const t = await getTranslations('auth.forgot');
  return (
    <AuthShell title={t('title')} lede={t('lede')}>
      <ForgotForm />
    </AuthShell>
  );
}
