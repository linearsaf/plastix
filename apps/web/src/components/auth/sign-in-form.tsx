'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button.tsx';
import { FormMessage } from '@/components/ui/form-message.tsx';
import { PasswordField } from '@/components/ui/password-field.tsx';
import { TextField } from '@/components/ui/text-field.tsx';
import { Link } from '@/i18n/navigation.ts';
import { authClient } from '@/lib/auth/client.ts';
import { hardNavigate } from '@/lib/hard-navigate.ts';
import { type AuthErrorKey, authErrorKey } from './error-key.ts';
import { GoogleButton, OrDivider } from './google-button.tsx';
import { field, useSubmit } from './use-submit.ts';

export const linkClass =
  'font-medium text-ink underline decoration-line-strong decoration-1 underline-offset-4 transition-[text-decoration-color] duration-(--duration-fast) hover:decoration-glacier-deep focus-visible:outline-glacier-deep';

export function SignInForm({
  next,
  googleEnabled,
  initialError,
}: {
  /** Already validated by safeNext. */
  next: string;
  googleEnabled: boolean;
  initialError?: AuthErrorKey;
}) {
  const t = useTranslations('auth');
  const { state, onSubmit, submitting } = useSubmit(async (data) => {
    const { error } = await authClient.signIn.email({
      email: field(data, 'email'),
      password: field(data, 'password'),
    });
    if (error) return { kind: 'error', key: authErrorKey(error) };
    hardNavigate(next);
    return { kind: 'done' };
  });
  const errorKey = state.kind === 'error' ? state.key : state.kind === 'idle' ? initialError : undefined;

  return (
    <div className="flex flex-col gap-6">
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5" noValidate={false}>
        {errorKey && <FormMessage kind="error">{t(`errors.${errorKey}`)}</FormMessage>}
        <TextField
          id="email"
          name="email"
          label={t('common.email')}
          type="email"
          autoComplete="username"
          spellCheck={false}
          enterKeyHint="next"
          required
        />
        <div className="flex flex-col gap-2">
          <PasswordField
            id="current-password"
            name="password"
            label={t('common.password')}
            autoComplete="current-password"
            enterKeyHint="done"
            required
          />
          <Link href="/lupa-sandi" className={`self-start text-[14px] ${linkClass}`}>
            {t('signIn.forgot')}
          </Link>
        </div>
        <Button variant="primary" size="lg" type="submit" loading={submitting} className="w-full">
          {t('signIn.submit')}
        </Button>
      </form>
      {googleEnabled && (
        <>
          <OrDivider />
          <GoogleButton next={next} />
        </>
      )}
      <p className="text-[14.5px] text-ink-soft">
        {t('signIn.noAccount')}{' '}
        <Link href="/daftar" className={linkClass}>
          {t('signIn.signUp')}
        </Link>
      </p>
    </div>
  );
}
