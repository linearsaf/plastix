'use client';

import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { CellGrid } from '@/components/ui/cell-grid.tsx';
import { Figure } from '@/components/ui/figure.tsx';
import { cx } from '@/lib/cx.ts';
import type { Item } from '@/lib/workspace/items.ts';
import { errorCode, hoursMinutes, rupiah } from '@/lib/workspace/view.ts';
import { useCheckText } from './checks-list.tsx';
import { Progress } from './progress.tsx';

export interface ResultPanelProps {
  /** The selected item; none yet in the empty workspace. */
  item?: Item | undefined;
  /** The file is being read in the browser (before the item exists). */
  reading?: boolean;
  onRetry: () => void;
  onReupload: () => void;
  onPickAgain: () => void;
}

type Marker = 'ok' | 'working' | 'fail' | 'none';

interface View {
  title: string;
  marker: Marker;
  /** Bar value; null = indeterminate; undefined = no work in progress. */
  bar?: number | null | undefined;
  /** Mono figure beside the title (a percentage). */
  figure?: string | undefined;
  note?: ReactNode;
  action?: { label: string; onClick: () => void } | undefined;
}

const MARKER: Record<Marker, string> = {
  ok: 'rounded-[3px] bg-ok',
  working: 'rounded-[3px] border border-ink',
  fail: 'rounded-[3px] bg-fail',
  none: 'rounded-[3px] border border-ink/35',
};

/**
 * The fixed-height result block: a status line with the Print Ready slicing bar, the weight
 * · time · price cells, and one note area. Every state (empty, uploading, each slicing phase, a
 * price, review, rejection, an error) fills the same rows, so nothing around it moves when a quote
 * changes. Long notes are clamped, never allowed to grow the block.
 */
export function ResultPanel({ item, reading = false, onRetry, onReupload, onPickAgain }: ResultPanelProps) {
  const t = useTranslations('workspace.result');
  const tErrors = useTranslations('workspace.errors');
  const tUnits = useTranslations('workspace.units');
  const format = useFormatter();
  const checkText = useCheckText();
  const percent = (fraction: number) => format.number(fraction, { style: 'percent' });

  const quote = item?.quote;
  const result = quote?.state === 'done' ? quote.result : undefined;
  const view = ((): View => {
    if (!item) {
      return reading
        ? { title: t('reading'), marker: 'working', bar: null, note: t('empty') }
        : { title: t('label'), marker: 'none', note: t('empty') };
    }
    if (item.upload.state === 'error') {
      return {
        title: t('uploading'),
        marker: 'fail',
        note: tErrors(errorCode(item.upload.code)),
        action: { label: t('retry'), onClick: onRetry },
      };
    }
    if (!item.unitAnswered) return { title: tUnits('waiting'), marker: 'none' };
    if (item.upload.state === 'uploading') {
      return {
        title: t('uploading'),
        marker: 'working',
        bar: item.upload.fraction,
        figure: percent(item.upload.fraction),
      };
    }
    if (!quote || quote.state === 'idle') return { title: t('uploading'), marker: 'working', bar: null };
    if (quote.state === 'requesting') return { title: t('requesting'), marker: 'working', bar: null };
    if (quote.state === 'slicing') {
      const { phase, pct } = quote.progress;
      return {
        title: t(`phases.${phase}`),
        marker: 'working',
        bar: phase === 'queued' ? null : pct / 100,
        figure: phase === 'queued' ? undefined : percent(pct / 100),
      };
    }
    if (quote.state === 'failed') {
      return {
        title: tErrors(errorCode(quote.code)),
        marker: 'fail',
        action: { label: t('retry'), onClick: onRetry },
      };
    }
    if (quote.state === 'expired') {
      return {
        title: t('expired'),
        marker: 'fail',
        action: item.source ? undefined : { label: t('pickAgain'), onClick: onPickAgain },
      };
    }
    const done = quote.result;
    const reasonCheck = done.checks.find((c) => c.status === done.status && c.status !== 'PASS');
    const reason = reasonCheck ? checkText(reasonCheck, item.scaleBp) : done.reason;
    if (done.status === 'REJECT') {
      return {
        title: t('reject'),
        marker: 'fail',
        note: reason,
        action: { label: t('reupload'), onClick: onReupload },
      };
    }
    if (done.status === 'MANUAL_REVIEW') {
      return {
        title: t('review'),
        marker: 'fail',
        note: (
          <>
            {reason && <span className="block">{reason}</span>}
            <span className="block font-semibold">{t('reviewBody')}</span>
          </>
        ),
      };
    }
    if (done.priceIdr === undefined) return { title: t('noPrice'), marker: 'fail', note: reason };
    if (quote.repricing) return { title: t('repricing'), marker: 'working', bar: null };
    const valid = t('validUntil', {
      date: format.dateTime(new Date(done.expiresAt), { day: 'numeric', month: 'long' }),
    });
    return {
      title: done.status === 'PASS' ? t('pass') : t('warn'),
      marker: 'ok',
      note: done.provisional ? (
        <>
          <span className="block">{t('provisionalHint')}</span>
          <span className="block font-mono text-[12px]">{valid}</span>
        </>
      ) : (
        <span className="font-mono text-[12px]">{valid}</span>
      ),
    };
  })();

  const noValue = (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{t('noValue')}</span>
    </>
  );
  const time = result?.printTimeSeconds != null ? hoursMinutes(result.printTimeSeconds) : undefined;
  const price = result?.priceIdr !== undefined && !(quote?.state === 'done' && quote.repricing);
  const slotBreakdown =
    result?.slotWeightsG && result.slotWeightsG.length > 1
      ? result.slotWeightsG
          .map((w, i) =>
            t('amsSlotWeight', { slot: i + 1, weight: format.number(w, { maximumFractionDigits: 1 }) }),
          )
          .join(' · ')
      : undefined;
  const announcement =
    result && result.priceIdr !== undefined && result.weightG !== null && time
      ? t('priced', {
          weight: format.number(result.weightG, { maximumFractionDigits: 1 }),
          hours: time.hours,
          minutes: time.minutes,
          price: rupiah.format(result.priceIdr),
        })
      : view.title;

  return (
    <section
      aria-label={t('label')}
      data-testid="result-panel"
      className="flex h-[300px] flex-col overflow-hidden @md:h-[228px]"
    >
      <div className="flex h-12 shrink-0 items-center gap-2.5 px-5">
        <span aria-hidden="true" className={cx('size-2 shrink-0', MARKER[view.marker])} />
        <p className="min-w-0 flex-1 truncate text-[13.5px] leading-5 font-semibold text-ink">{view.title}</p>
        {view.figure && (
          <span className="shrink-0 font-mono text-[12px] text-glacier-ink">{view.figure}</span>
        )}
      </div>
      <Progress
        value={view.bar ?? null}
        idle={view.bar === undefined}
        label={view.bar === undefined ? t('progress') : view.title}
      />

      <CellGrid
        tone="glacier"
        framed={false}
        cols={2}
        className="shrink-0 border-ink/10 border-b bg-raised/25 @md:grid-cols-[0.85fr_1fr_1.35fr]"
      >
        <Figure
          tone="glacier"
          label={t('weight')}
          value={
            result?.weightG != null ? format.number(result.weightG, { maximumFractionDigits: 1 }) : noValue
          }
          {...(result?.weightG != null && { unit: 'g' })}
        />
        <Figure
          tone="glacier"
          label={t('time')}
          value={time ? t('duration', { hours: time.hours, minutes: time.minutes }) : noValue}
        />
        <Figure
          tone="glacier"
          emphasis
          label={price && result?.provisional ? t('provisional') : t('price')}
          value={price && result?.priceIdr !== undefined ? `Rp ${rupiah.format(result.priceIdr)}` : noValue}
          className="col-span-2 @md:col-span-1"
        />
      </CellGrid>

      <div className="flex min-h-0 flex-1 items-start justify-between gap-3 px-5 py-3">
        <div className="line-clamp-4 min-w-0 flex-1 text-[12.5px] leading-[1.45] text-pretty text-glacier-ink">
          {price && item && item.quantity > 1 && (
            <span className="block font-mono text-[12px] font-semibold text-ink">
              {t('priceFor', { quantity: item.quantity })}
            </span>
          )}
          {slotBreakdown && (
            <span className="block font-mono text-[12px] font-semibold text-ink">
              {t('amsWeights', { breakdown: slotBreakdown })}
            </span>
          )}
          {view.note}
        </div>
        {view.action && (
          <Button
            variant="primary"
            tone="glacier"
            onClick={view.action.onClick}
            className="shrink-0 pointer-coarse:h-11"
          >
            {view.action.label}
          </Button>
        )}
      </div>

      <output aria-live="polite" className="sr-only">
        {announcement}
      </output>
    </section>
  );
}
