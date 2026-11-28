import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell.tsx';
import { SignInForm } from '@/components/auth/sign-in-form.tsx';
import { getPathname } from '@/i18n/navigation.ts';
import { safeNext } from '@/lib/auth/safe-next.ts';
import { getSession, googleEnabled } from '@/lib/auth/server.ts';
import { one, type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'auth.signIn.title');

export default async function SignInPage({ params, searchParams }: PageProps) {
  const locale = await pageLocale(params);
  const query = await searchParams;
  const next = safeNext(one(query.next), getPathname({ locale, href: '/' }));
  const session = await getSession();
  if (session && !session.user.isAnonymous) redirect(next);
  const t = await getTranslations('auth.signIn');
  return (
    <AuthShell title={t('title')} lede={t('lede')}>
      <SignInForm
        next={next}
        googleEnabled={googleEnabled()}
        {...(one(query.error) === 'google' && { initialError: 'googleFailed' as const })}
      />
    </AuthShell>
  );
}
