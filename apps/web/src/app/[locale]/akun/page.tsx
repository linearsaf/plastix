import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { DataControls } from '@/components/account/data-controls.tsx';
import { PasswordForm } from '@/components/account/password-form.tsx';
import { ProfileForm } from '@/components/account/profile-form.tsx';
import { SignOutButton } from '@/components/account/sign-out-button.tsx';
import { linkClass } from '@/components/auth/sign-in-form.tsx';
import { Link } from '@/i18n/navigation.ts';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import { hasOpenOrders } from '@/lib/server/account-data.ts';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'account.title');

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-6">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

export default async function AccountPage({ params }: PageProps) {
  await pageLocale(params);
  const { user } = await requireSession('/akun');
  const t = await getTranslations('account');
  const auth = await getTranslations('auth');
  const openOrders = await hasOpenOrders(getDb(), user.id);
  return (
    <main id="main" className="mx-auto flex w-full max-w-[36rem] flex-col gap-8 px-5 pt-10 pb-20 sm:pt-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-[clamp(30px,5vw,40px)] leading-[1.05] font-extrabold font-stretch-[112%] tracking-[-0.02em] text-ink">
          {t('title')}
        </h1>
        <p className="text-ink-soft">{t('lede')}</p>
      </header>
      <Section title={t('profile')}>
        <dl className="flex flex-col gap-1">
          <dt className="text-[14px] font-medium text-ink">{auth('common.email')}</dt>
          <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono text-[14px] text-ink">{user.email}</span>
            <span
              data-squircle={8}
              className="sq-badge border border-line bg-raised px-2 py-0.5 text-[12px] font-medium text-ink"
            >
              {user.emailVerified ? t('verified') : t('unverified')}
            </span>
            {!user.emailVerified && (
              <Link href="/verifikasi-email" className={`text-[14px] ${linkClass}`}>
                {auth('verify.resend')}
              </Link>
            )}
          </dd>
        </dl>
        <ProfileForm name={user.name} />
      </Section>
      <Section title={t('security')}>
        <PasswordForm />
      </Section>
      <Section title={t('orders')}>
        <p className="text-[14.5px] text-ink-soft">{t('ordersHint')}</p>
        <div>
          <Link href="/lacak" className={`text-[14.5px] ${linkClass}`}>
            {t('viewOrders')}
          </Link>
        </div>
      </Section>
      <Section title={t('data.title')}>
        <DataControls hasOpenOrders={openOrders} />
      </Section>
      <div className="border-t border-line pt-6">
        <SignOutButton />
      </div>
    </main>
  );
}
