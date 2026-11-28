'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button.tsx';
import { cx } from '@/lib/cx.ts';
import type { QuoteCheck, QuoteResult } from '@/lib/workspace/api.ts';
import { checkVariant, isKnownCheck, maxScaleOf, needsReorientation } from '@/lib/workspace/view.ts';

/**
 * Bilingual text of a sandbox check; the sandbox's own (Indonesian) message for unknown codes. A
 * largest scale is shown as the customer's scale (`scaleBp`, the scale the check was made at).
 */
export function useCheckText() {
  const t = useTranslations('workspace.checks.codes');
  const format = useFormatter();
  return (check: QuoteCheck, scaleBp = 10_000): string => {
    if (!isKnownCheck(check.code)) return check.message;
    const key = `${check.code}.${checkVariant(check)}`;
    if (!t.has(key)) return check.message;
    const max = check.details.max_scale;
    const pct =
      typeof max === 'number'
        ? format.number(Math.floor(scaleBp * max) / 100, { maximumFractionDigits: 2 })
        : '';
    return t(key, { pct });
  };
}

const MARKER: Record<QuoteCheck['status'], string> = {
  PASS: 'rounded-[3px] bg-ok',
  WARN: 'rounded-[3px] border border-ink',
  MANUAL_REVIEW: 'rounded-[3px] bg-fail',
  REJECT: 'rounded-[3px] bg-fail',
};

export interface ChecksListProps {
  result: QuoteResult;
  /** The current customer scale in basis points, for "Skala ke X %". */
  scaleBp: number;
  onScaleTo: (scaleBp: number) => void;
  onAutoOrient: () => void;
  /** No file in memory (after a reload): fixes cannot be applied. */
  disabled?: boolean;
}

/**
 * The sandbox's checks for the finished quote, worst first, with the fix a check offers: "Skala
 * ke X %" for a model that is too large, "Putar otomatis" for one that fits once turned.
 */
export function ChecksList({ result, scaleBp, onScaleTo, onAutoOrient, disabled = false }: ChecksListProps) {
  const t = useTranslations('workspace.checks');
  const text = useCheckText();
  const format = useFormatter();
  const max = maxScaleOf(result);
  const target = max !== undefined ? Math.floor(scaleBp * max) : undefined;
  const order = { REJECT: 0, MANUAL_REVIEW: 1, WARN: 2, PASS: 3 } as const;
  const checks = [...result.checks].sort((a, b) => order[a.status] - order[b.status]);

  if (checks.length === 0) return null;
  return (
    <div className="flex flex-col gap-3 px-5 py-4">
      <h3 className="text-[12px] leading-4 font-semibold tracking-[0.06em] text-glacier-ink uppercase">
        {t('label')}
      </h3>
      <ul className="flex flex-col gap-1.5 text-[13px] leading-5 text-ink">
        {checks.map((check) => (
          <li key={check.code} className="flex items-start gap-2.5">
            <span aria-hidden="true" className={cx('mt-[6px] size-2 shrink-0', MARKER[check.status])} />
            <span className="min-w-0 text-pretty">
              {text(check, scaleBp)}
              <span className="sr-only">
                {' ('}
                {t(`status.${check.status}`)}
                {')'}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {(target !== undefined || needsReorientation(result)) && (
        <div className="flex flex-wrap gap-2">
          {target !== undefined && target >= 1_000 && (
            <Button
              variant="primary"
              tone="glacier"
              disabled={disabled}
              onClick={() => onScaleTo(target)}
              className="pointer-coarse:h-11"
            >
              {t('scaleTo', { pct: format.number(target / 100, { maximumFractionDigits: 2 }) })}
            </Button>
          )}
          {needsReorientation(result) && (
            <Button
              variant="primary"
              tone="glacier"
              disabled={disabled}
              onClick={onAutoOrient}
              className="pointer-coarse:h-11"
            >
              {t('autoOrient')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
