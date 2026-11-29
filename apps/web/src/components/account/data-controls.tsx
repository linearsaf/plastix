'use client';

import { Trash2, UserX } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { postAdmin } from '@/components/admin/admin-fields.tsx';
import { AdminSheet } from '@/components/admin/admin-sheet.tsx';
import { Button } from '@/components/ui/button.tsx';

type Sheet = 'files' | 'account' | null;

/**
 * Self-service data deletion (PRD §8, M9-Q5). Both actions confirm in a dialog first; deleting the
 * account then needs the emailed link, so a stolen session alone cannot erase it.
 */
export function DataControls({ hasOpenOrders }: { hasOpenOrders: boolean }) {
  const t = useTranslations('account.data');
  const locale = useLocale();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function confirm() {
    if (!sheet) return;
    setBusy(true);
    setError(null);
    const res =
      sheet === 'files'
        ? await postAdmin('/api/account/files', {})
        : await postAdmin('/api/account/delete-request', { locale });
    setBusy(false);
    if (!res.ok) {
      setError(t.has(`errors.${res.reason}`) ? t(`errors.${res.reason}` as never) : t('errors.generic'));
      return;
    }
    setDone(sheet === 'files' ? t('filesDone') : t('accountRequested'));
    setSheet(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[14.5px] text-ink-soft">{t('lede')}</p>
      {hasOpenOrders && (
        <p data-squircle={14} className="sq-tile border border-line bg-raised p-3 text-[14px] text-ink">
          {t('openOrders')}
        </p>
      )}
      {done && (
        <p
          role="status"
          data-squircle={14}
          className="sq-tile border border-ok/30 bg-ok/5 p-3 text-[14px] text-ok-ink"
        >
          {done}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={hasOpenOrders}
          onClick={() => {
            setError(null);
            setSheet('files');
          }}
        >
          <Trash2 aria-hidden="true" />
          {t('deleteFiles')}
        </Button>
        <Button
          variant="secondary"
          disabled={hasOpenOrders}
          onClick={() => {
            setError(null);
            setSheet('account');
          }}
        >
          <UserX aria-hidden="true" />
          {t('deleteAccount')}
        </Button>
      </div>

      <AdminSheet
        open={sheet !== null}
        title={sheet === 'files' ? t('filesTitle') : t('accountTitle')}
        onClose={() => setSheet(null)}
      >
        <div className="flex flex-col gap-4">
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[14px] text-ink">
            {(sheet === 'files' ? (['f1', 'f2', 'f3'] as const) : (['a1', 'a2', 'a3', 'a4'] as const)).map(
              (k) => (
                <li key={k}>{t(`points.${k}`)}</li>
              ),
            )}
          </ul>
          {error && (
            <p role="alert" className="text-[14px] font-medium text-fail">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" autoFocus onClick={() => setSheet(null)}>
              {t('keep')}
            </Button>
            <Button variant="primary" loading={busy} onClick={() => void confirm()}>
              {sheet === 'files' ? t('confirmFiles') : t('confirmAccount')}
            </Button>
          </div>
        </div>
      </AdminSheet>
    </div>
  );
}
