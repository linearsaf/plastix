'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cx } from '@/lib/cx.ts';
import { CHECKS, type Check, type CheckState } from '@/lib/model-state.ts';
import type { StageMode } from './stage-frame.tsx';

const MARKER: Record<StageMode, Record<CheckState, string>> = {
  light: { pass: 'bg-glacier', pending: 'border border-current/45', fail: 'bg-fail' },
  dark: { pass: 'bg-ok-dark', pending: 'border border-current/45', fail: 'bg-fail-dark' },
};

export interface StageChecksProps {
  checks: Record<Check, CheckState>;
  stageMode: StageMode;
}

/**
 * The six automatic checks under the plate. Everyday visitors see one line ("Siap cetak · 6
 * pemeriksaan lolos"); makers open it for the technical list. A failed check opens the list
 * straight away, with a plain-language fix under each failure.
 */
export function StageChecks({ checks, stageMode }: StageChecksProps) {
  const t = useTranslations('home.stage');
  const passed = CHECKS.filter((check) => checks[check] === 'pass').length;
  const failed = CHECKS.filter((check) => checks[check] === 'fail');
  const allPass = passed === CHECKS.length;
  const summary = allPass
    ? t('checksSummary.ready', { count: CHECKS.length })
    : failed.length > 0
      ? t('checksSummary.failed', { count: failed.length })
      : t('checksSummary.pending', { passed, total: CHECKS.length });
  const summaryState: CheckState = failed.length > 0 ? 'fail' : allPass ? 'pass' : 'pending';
  const ring = stageMode === 'light' ? 'focus-visible:outline-ink' : 'focus-visible:outline-glacier';

  return (
    <details
      // A failure is something to act on: show it without a click.
      open={failed.length > 0 || undefined}
      className="group border-current/10 border-t px-5 sm:px-7"
    >
      <summary
        className={cx(
          'flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 font-mono text-[12px] leading-5 [&::-webkit-details-marker]:hidden',
          ring,
        )}
      >
        <span
          aria-hidden="true"
          className={cx('size-2 shrink-0 rounded-full', MARKER[stageMode][summaryState])}
        />
        <span className="font-semibold">{summary}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-3.5 opacity-70 transition-transform duration-(--duration-fast) ease-out group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <ul
        aria-label={t('checksLabel')}
        className="grid grid-cols-2 gap-x-3 gap-y-1.5 pb-4 font-mono text-[11.5px] leading-5 sm:flex sm:flex-wrap sm:justify-between"
      >
        {CHECKS.map((check) => (
          <li
            key={check}
            className={cx(
              'flex flex-col',
              checks[check] === 'fail' ? 'col-span-2 sm:basis-full' : '',
              checks[check] === 'pending' ? 'opacity-75' : 'opacity-85',
            )}
          >
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={cx('size-2 shrink-0 rounded-[3px]', MARKER[stageMode][checks[check]])}
              />
              <span>{t(`checks.${check}`)}</span>
              <span className="sr-only">
                {' ('}
                {t(`checkState.${checks[check]}`)}
                {')'}
              </span>
            </span>
            {checks[check] === 'fail' && (
              <span className="mt-0.5 pl-4 font-sans text-[12.5px] leading-snug opacity-90">
                {t(`checkFix.${check}`)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
