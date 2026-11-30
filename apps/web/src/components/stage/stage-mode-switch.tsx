'use client';

import { useTranslations } from 'next-intl';
import { cx } from '@/lib/cx.ts';
import type { StageMode } from './stage-frame.tsx';

export interface StageModeSwitchProps {
  value: StageMode;
  onChange: (mode: StageMode) => void;
  className?: string | undefined;
}

/** The Light/Dark stage switch. Each button keeps a 44 × 44 px touch area around its compact look. */
export function StageModeSwitch({ value, onChange, className }: StageModeSwitchProps) {
  const t = useTranslations('home.stage');

  // Ink on the light stage; the dark stage needs the glacier ring.
  const ring = value === 'light' ? 'focus-visible:outline-ink' : 'focus-visible:outline-glacier';
  return (
    <fieldset
      aria-label={t('modeLabel')}
      data-squircle={10}
      className={cx(
        'sq-mark m-0 inline-flex items-center border-0 bg-current/10 p-0.5 text-[11px] font-medium',
        className,
      )}
    >
      <button
        type="button"
        data-squircle={8}
        aria-pressed={value === 'light'}
        onClick={() => onChange('light')}
        className={cx(
          'sq-badge min-h-11 min-w-11 cursor-pointer px-2.5 py-1 transition',
          ring,
          value === 'light' ? 'bg-raised text-ink shadow-sm' : 'opacity-70 hover:opacity-100',
        )}
      >
        {t('modeLight')}
      </button>
      <button
        type="button"
        data-squircle={8}
        aria-pressed={value === 'dark'}
        onClick={() => onChange('dark')}
        className={cx(
          'sq-badge min-h-11 min-w-11 cursor-pointer px-2.5 py-1 transition',
          ring,
          value === 'dark' ? 'bg-glacier font-semibold text-ink shadow-sm' : 'opacity-70 hover:opacity-100',
        )}
      >
        {t('modeDark')}
      </button>
    </fieldset>
  );
}
