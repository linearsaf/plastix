'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonClassName } from '@/components/ui/button.tsx';
import { FormMessage } from '@/components/ui/form-message.tsx';
import { getPathname } from '@/i18n/navigation.ts';
import { authClient } from '@/lib/auth/client.ts';
import { authErrorKey } from './error-key.ts';
import { useSubmit } from './use-submit.ts';

export type VerifyState = 'pending' | 'expired' | 'done';

/**
 * Email verification page body. `pending`: signed in, not verified yet. `expired`: the link
 * failed. `done`: verified. Resending needs a signed-in email.
 */
export function VerifyPanel({
  state,
  email,
  next,
}: {
  state: VerifyState;
  email: string | null;
  next: string;
}) {
  const t = useTranslations('auth.verify');
  const errors = useTranslations('auth.errors');
  const signIn = useTranslations('auth.signIn');
  const locale = useLocale();
  const here = getPathname({ locale, href: '/verifikasi-email' });
  const resend = useSubmit(async () => {
    if (!email) return { kind: 'idle' };
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: here });
    return error ? { kind: 'error', key: authErrorKey(error) } : { kind: 'done' };
  });

  if (state === 'done') {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold text-forest">{t('doneTitle')}</h2>
        <p className="text-ink-soft">{t('doneBody')}</p>
        <a href={next} className={buttonClassName('primary', { size: 'lg', className: 'w-full' })}>
          {t('continue')}
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {state === 'expired' ? (
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold text-forest">{t('expiredTitle')}</h2>
          <p className="text-ink-soft">{t('expiredBody')}</p>
        </div>
      ) : (
        email && <p className="text-ink-soft">{t('pending', { email })}</p>
      )}
      {resend.state.kind === 'done' && email && (
        <FormMessage kind="success">{t('resent', { email })}</FormMessage>
      )}
      {resend.state.kind === 'error' && <FormMessage kind="error">{errors(resend.state.key)}</FormMessage>}
      {email ? (
        <form onSubmit={resend.onSubmit}>
          <Button variant="secondary" size="lg" type="submit" loading={resend.submitting} className="w-full">
            {t('resend')}
          </Button>
        </form>
      ) : (
        <>
          <p className="text-ink-soft">{t('signInFirst')}</p>
          <Button
            variant="primary"
            size="lg"
            href={{ pathname: '/masuk', query: { next: here } }}
            className="w-full"
          >
            {signIn('submit')}
          </Button>
        </>
      )}
    </div>
  );
}
