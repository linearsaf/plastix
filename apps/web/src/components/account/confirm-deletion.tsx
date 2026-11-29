'use client';

import { CheckCircle2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { postAdmin } from '@/components/admin/admin-fields.tsx';
import { Button } from '@/components/ui/button.tsx';

/**
 * The page behind the emailed link. Opening it changes nothing (mail scanners prefetch links);
 * only pressing the button deletes.
 */
export function ConfirmDeletion({ token }: { token: string }) {
  const t = useTranslations('account.confirm');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<'idle' | 'done' | string>('idle');

  if (state === 'done') {
    return (
      <div className="flex flex-col items-start gap-4">
        <p role="status" className="flex items-start gap-3 text-[15px] font-medium text-ok-ink">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          {t('done')}
        </p>
        <Button variant="secondary" href="/">
          {t('home')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[14.5px] text-ink">
        {(['p1', 'p2', 'p3'] as const).map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
      {state !== 'idle' && (
        <p role="alert" className="text-[14px] font-medium text-fail">
          {t.has(`errors.${state}`) ? t(`errors.${state}` as never) : t('errors.generic')}
        </p>
      )}
      <Button
        variant="primary"
        size="lg"
        loading={busy}
        disabled={token === ''}
        className="w-full sm:w-fit"
        onClick={async () => {
          setBusy(true);
          const res = await postAdmin('/api/account/delete-confirm', { token, locale });
          setBusy(false);
          setState(res.ok ? 'done' : res.reason);
        }}
      >
        {t('confirm')}
      </Button>
    </div>
  );
}
