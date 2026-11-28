'use client';

import { useTranslations } from 'next-intl';
import { authErrorKey } from '@/components/auth/error-key.ts';
import { field, useSubmit } from '@/components/auth/use-submit.ts';
import { Button } from '@/components/ui/button.tsx';
import { FormMessage } from '@/components/ui/form-message.tsx';
import { TextField } from '@/components/ui/text-field.tsx';
import { authClient } from '@/lib/auth/client.ts';

export function ProfileForm({ name }: { name: string }) {
  const t = useTranslations();
  const { state, setState, onSubmit, submitting } = useSubmit(async (data) => {
    const { error } = await authClient.updateUser({ name: field(data, 'name') });
    return error ? { kind: 'error', key: authErrorKey(error) } : { kind: 'done' };
  });
  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
      <TextField
        id="name"
        name="name"
        label={t('auth.common.name')}
        autoComplete="name"
        defaultValue={name}
        required
        onInput={() => state.kind !== 'idle' && setState({ kind: 'idle' })}
      />
      {state.kind === 'done' && <FormMessage kind="success">{t('account.saved')}</FormMessage>}
      {state.kind === 'error' && <FormMessage kind="error">{t(`auth.errors.${state.key}`)}</FormMessage>}
      <Button variant="secondary" type="submit" loading={submitting} className="self-start">
        {t('account.saveName')}
      </Button>
    </form>
  );
}
