'use client';

import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@plastix/auth/policy';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, buttonClassName } from '@/components/ui/button.tsx';
import { FormMessage } from '@/components/ui/form-message.tsx';
import { PasswordField } from '@/components/ui/password-field.tsx';
import { TextField } from '@/components/ui/text-field.tsx';
import { getPathname, Link } from '@/i18n/navigation.ts';
import { authClient } from '@/lib/auth/client.ts';
import { authErrorKey } from './error-key.ts';
import { GoogleButton, OrDivider } from './google-button.tsx';
import { linkClass } from './sign-in-form.tsx';
import { field, useSubmit } from './use-submit.ts';

export function SignUpForm({ next, googleEnabled }: { next: string; googleEnabled: boolean }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [email, setEmail] = useState('');
  const { state, onSubmit, submitting } = useSubmit(async (data) => {
    const address = field(data, 'email');
    const { error } = await authClient.signUp.email({
      name: field(data, 'name'),
      email: address,
      password: field(data, 'password'),
      // The verification link lands here; the page reads the outcome (and the language) from it.
      callbackURL: getPathname({ locale, href: '/verifikasi-email' }),
    });
    if (error) return { kind: 'error', key: authErrorKey(error) };
    setEmail(address);
    return { kind: 'done' };
  });

  if (state.kind === 'done') {
    return (
      <div className="flex flex-col gap-5">
        <FormMessage kind="success" title={t('signUp.doneTitle')}>
          {t('signUp.doneBody', { email })}
        </FormMessage>
        <a href={next} className={buttonClassName('primary', { size: 'lg', className: 'w-full' })}>
          {t('signUp.continue')}
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        {state.kind === 'error' && <FormMessage kind="error">{t(`errors.${state.key}`)}</FormMessage>}
        <TextField
          id="name"
          name="name"
          label={t('common.name')}
          autoComplete="name"
          enterKeyHint="next"
          required
        />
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
        <PasswordField
          id="new-password"
          name="password"
          label={t('common.password')}
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={MAX_PASSWORD_LENGTH}
          hint={t('common.passwordHint')}
          enterKeyHint="done"
          required
        />
        <Button variant="primary" size="lg" type="submit" loading={submitting} className="w-full">
          {t('signUp.submit')}
        </Button>
      </form>
      {googleEnabled && (
        <>
          <OrDivider />
          <GoogleButton next={next} />
        </>
      )}
      <p className="text-[14.5px] text-ink-soft">
        {t('signUp.haveAccount')}{' '}
        <Link href="/masuk" className={linkClass}>
          {t('signUp.signIn')}
        </Link>
      </p>
    </div>
  );
}
