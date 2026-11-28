'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { FormMessage } from '@/components/ui/form-message.tsx';
import { TextField } from '@/components/ui/text-field.tsx';
import { getPathname, Link } from '@/i18n/navigation.ts';
import { authClient } from '@/lib/auth/client.ts';
import { linkClass } from './sign-in-form.tsx';
import { field, useSubmit } from './use-submit.ts';

/** Always answers the same way, so the page never reveals whether an email has an account. */
export function ForgotForm() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [email, setEmail] = useState('');
  const { state, onSubmit, submitting } = useSubmit(async (data) => {
    const address = field(data, 'email');
    const { error } = await authClient.requestPasswordReset({
      email: address,
      redirectTo: getPathname({ locale, href: '/atur-ulang-sandi' }),
    });
    if (error?.status === 429) return { kind: 'error', key: 'rateLimited' };
    setEmail(address);
    return { kind: 'done' };
  });

  return (
    <div className="flex flex-col gap-6">
      {state.kind === 'done' ? (
        <FormMessage kind="success" title={t('forgot.doneTitle')}>
          {t('forgot.doneBody', { email })}
        </FormMessage>
      ) : (
        <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
          {state.kind === 'error' && <FormMessage kind="error">{t(`errors.${state.key}`)}</FormMessage>}
          <TextField
            id="email"
            name="email"
            label={t('common.email')}
            type="email"
            autoComplete="username"
            spellCheck={false}
            enterKeyHint="send"
            required
          />
          <Button variant="primary" size="lg" type="submit" loading={submitting} className="w-full">
            {t('forgot.submit')}
          </Button>
        </form>
      )}
      <Link href="/masuk" className={`self-start text-[14.5px] ${linkClass}`}>
        {t('forgot.back')}
      </Link>
    </div>
  );
}
