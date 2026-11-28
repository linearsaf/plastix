import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell.tsx';
import { SignUpForm } from '@/components/auth/sign-up-form.tsx';
import { getPathname } from '@/i18n/navigation.ts';
import { safeNext } from '@/lib/auth/safe-next.ts';
import { getSession, googleEnabled } from '@/lib/auth/server.ts';
import { one, type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'auth.signUp.title');

export default async function SignUpPage({ params, searchParams }: PageProps) {
  const locale = await pageLocale(params);
  const next = safeNext(one((await searchParams).next), getPathname({ locale, href: '/akun' }));
  const session = await getSession();
  if (session && !session.user.isAnonymous) redirect(next);
  const t = await getTranslations('auth.signUp');
  return (
    <AuthShell title={t('title')} lede={t('lede')}>
      <SignUpForm next={next} googleEnabled={googleEnabled()} />
    </AuthShell>
  );
}
