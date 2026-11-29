'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { useRouter } from '@/i18n/navigation.ts';
import { postAdmin } from './admin-fields.tsx';

/** "Terapkan ke printer" (M9-Q6): the owner decides when early calibration data may move prices. */
export function ApplyFactorButton({ printerId, factor }: { printerId: string; factor: number }) {
  const t = useTranslations('adminReports');
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="secondary"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const res = await postAdmin('/api/admin/reports/time-factor', { printerId, factor });
          setBusy(false);
          if (res.ok) router.refresh();
          else
            setError(
              t.has(`errors.${res.reason}`) ? t(`errors.${res.reason}` as never) : t('errors.generic'),
            );
        }}
      >
        {t('applyFactor')}
      </Button>
      {error && (
        <p role="alert" className="text-[13px] text-fail">
          {error}
        </p>
      )}
    </div>
  );
}
