'use client';

import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@plastix/auth/policy';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button.tsx';
import { FormMessage } from '@/components/ui/form-message.tsx';
import { PasswordField } from '@/components/ui/password-field.tsx';
import { authClient } from '@/lib/auth/client.ts';
import { authErrorKey } from './error-key.ts';
import { field, useSubmit } from './use-submit.ts';

/** Landing of the reset link: Better Auth redirects here with `?token=` or `?error=INVALID_TOKEN`. */
export function ResetForm({ token, error }: { token: string | null; error: string | null }) {
  const t = useTranslations('auth');
  const { state, onSubmit, submitting } = useSubmit(async (data) => {
    const result = await authClient.resetPassword({
      newPassword: field(data, 'password'),
      token: token ?? '',
    });
    if (result.error) return { kind: 'error', key: authErrorKey(result.error) };
    return { kind: 'done' };
  });

  const expired = Boolean(error) || !token || (state.kind === 'error' && state.key === 'tokenExpired');
  if (expired) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold text-forest">{t('reset.expiredTitle')}</h2>
        <p className="text-ink-soft">{t('errors.tokenExpired')}</p>
        <Button variant="primary" size="lg" href="/lupa-sandi" className="w-full">
          {t('reset.requestNew')}
        </Button>
      </div>
    );
  }

  if (state.kind === 'done') {
    return (
      <div className="flex flex-col gap-5">
        <FormMessage kind="success" title={t('reset.doneTitle')}>
          {t('reset.doneBody')}
        </FormMessage>
        <Button variant="primary" size="lg" href="/masuk" className="w-full">
          {t('reset.signIn')}
        </Button>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
      {state.kind === 'error' && <FormMessage kind="error">{t(`errors.${state.key}`)}</FormMessage>}
      <PasswordField
        id="new-password"
        name="password"
        label={t('reset.newPassword')}
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        maxLength={MAX_PASSWORD_LENGTH}
        hint={t('common.passwordHint')}
        enterKeyHint="done"
        required
      />
      <Button variant="primary" size="lg" type="submit" loading={submitting} className="w-full">
        {t('reset.submit')}
      </Button>
    </form>
  );
}
