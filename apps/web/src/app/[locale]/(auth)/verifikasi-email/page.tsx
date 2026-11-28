import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell.tsx';
import { VerifyPanel, type VerifyState } from '@/components/auth/verify-panel.tsx';
import { getPathname, redirect } from '@/i18n/navigation.ts';
import { safeNext } from '@/lib/auth/safe-next.ts';
import { getSession } from '@/lib/auth/server.ts';
import { one, type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'auth.verify.title');

/**
 * Lands here from the verification link (`?error=` when it failed) and from pages that need a
 * verified email (`?next=`).
 */
export default async function VerifyPage({ params, searchParams }: PageProps) {
  const locale = await pageLocale(params);
  const query = await searchParams;
  const next = safeNext(one(query.next), getPathname({ locale, href: '/akun' }));
  const session = await getSession();
  const user = session && !session.user.isAnonymous ? session.user : null;
  const failed = one(query.error) !== null;
  if (!user && !failed) {
    redirect({
      href: { pathname: '/masuk', query: { next: getPathname({ locale, href: '/verifikasi-email' }) } },
      locale,
    });
  }
  const state: VerifyState = user?.emailVerified ? 'done' : failed ? 'expired' : 'pending';
  const t = await getTranslations('auth.verify');
  return (
    <AuthShell title={t('title')}>
      <VerifyPanel state={state} email={user?.email ?? null} next={next} />
    </AuthShell>
  );
}
