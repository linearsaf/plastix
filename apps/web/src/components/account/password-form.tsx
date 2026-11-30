'use client';

import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@taktils/auth/policy';
import { useTranslations } from 'next-intl';
import { authErrorKey } from '@/components/auth/error-key.ts';
import { field, useSubmit } from '@/components/auth/use-submit.ts';
import { Button } from '@/components/ui/button.tsx';
import { FormMessage } from '@/components/ui/form-message.tsx';
import { PasswordField } from '@/components/ui/password-field.tsx';
import { authClient } from '@/lib/auth/client.ts';

/** Changing the password signs out every other device. */
export function PasswordForm() {
  const t = useTranslations();
  const { state, onSubmit, submitting } = useSubmit(async (data) => {
    const { error } = await authClient.changePassword({
      currentPassword: field(data, 'currentPassword'),
      newPassword: field(data, 'newPassword'),
      revokeOtherSessions: true,
    });
    return error ? { kind: 'error', key: authErrorKey(error) } : { kind: 'done' };
  });
  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
      {state.kind === 'error' && <FormMessage kind="error">{t(`auth.errors.${state.key}`)}</FormMessage>}
      {state.kind === 'done' && <FormMessage kind="success">{t('account.passwordChanged')}</FormMessage>}
      <PasswordField
        id="current-password"
        name="currentPassword"
        label={t('account.currentPassword')}
        autoComplete="current-password"
        required
      />
      <PasswordField
        id="new-password"
        name="newPassword"
        label={t('account.newPassword')}
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        maxLength={MAX_PASSWORD_LENGTH}
        hint={t('auth.common.passwordHint')}
        required
      />
      <Button variant="secondary" type="submit" loading={submitting} className="self-start">
        {t('account.changePassword')}
      </Button>
    </form>
  );
}
