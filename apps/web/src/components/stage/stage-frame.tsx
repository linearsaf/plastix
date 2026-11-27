'use client';

import { Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '@/lib/cx.ts';
import { CHECKS, type Check, type CheckState } from '@/lib/model-state.ts';

const highlight = (chunks: ReactNode) => <span className="whitespace-nowrap text-chartreuse">{chunks}</span>;

const MARKER: Record<CheckState, string> = {
  pass: 'bg-chartreuse',
  pending: 'border border-chartreuse/60',
  fail: 'bg-coral',
};

export interface StageFrameProps extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'className'> {
  /** The plate. */
  children: ReactNode;
  /** Opens the workbench's file picker. */
  onChooseFile: () => void;
  /** Second label line: what sits on the plate ("Contoh · stand-hp-meja.stl"). */
  fileLabel: string;
  checks: Record<Check, CheckState>;
  /** Messages about the model on the plate (an error, colour notes), between the plate and the checks. */
  notice?: ReactNode;
  /** A secondary action under the drop hint ("Coba file contoh multi-warna"). */
  action?: ReactNode;
  /** A file is being dragged over the stage. */
  dragging?: boolean;
  className?: string | undefined;
}

/**
 * The neutral grey stage around the plate: printer label, file label, the drop hint (which opens the
 * picker), and the six automatic checks with their honest state. Presentational: `PlateStage`
 * passes the drop handlers through.
 */
export function StageFrame({
  children,
  onChooseFile,
  fileLabel,
  checks,
  notice,
  action,
  dragging = false,
  className,
  ...section
}: StageFrameProps) {
  const t = useTranslations('home.stage');

  return (
    <section
      aria-label={t('label')}
      data-dragging={dragging ? 'true' : undefined}
      {...section}
      className={cx(
        'stage-neutral flex min-w-0 flex-col text-paper outline-2 outline-transparent -outline-offset-8',
        'transition-[outline-color] duration-(--duration-fast) ease-out',
        dragging && 'outline-dashed outline-chartreuse',
        className,
      )}
    >
      {/* Phones put the secondary action on its own line under the labels; wider screens under the button. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 pt-4 sm:px-6 sm:pt-[18px]">
        <div className="flex min-w-0 flex-col gap-1 font-mono text-[12px] leading-[1.45] tracking-[0.04em] text-paper/70">
          {/* Phones get the short label so it sits on one line beside the button. */}
          <p className="md:hidden">{t.rich('printerShort', { hl: highlight })}</p>
          <p className="hidden md:block">{t.rich('printer', { hl: highlight })}</p>
          <p className="tracking-normal [overflow-wrap:anywhere]">{fileLabel}</p>
        </div>
        <button
          type="button"
          onClick={onChooseFile}
          className={cx(
            'inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 border border-chartreuse/60 border-dashed px-3 text-[13px] font-semibold leading-none',
            'transition-[border-color,background-color] duration-(--duration-fast) ease-out',
            'hover:border-chartreuse hover:bg-chartreuse/10 focus-visible:outline-chartreuse',
            dragging && 'border-chartreuse bg-chartreuse/10',
          )}
        >
          <Upload aria-hidden="true" className="size-4" strokeWidth={1.75} />
          <span className="md:hidden">{t('dropHintShort')}</span>
          <span className="hidden md:inline">{t('dropHint')}</span>
        </button>
        {action && (
          <div className="col-span-2 justify-self-start md:col-span-1 md:col-start-2 md:justify-self-end">
            {action}
          </div>
        )}
      </div>

      {/* From lg the stage height is set by the layout, so the plate sizes to both axes (cq units). */}
      <div className="grid min-h-0 flex-1 place-items-center px-4 py-3 sm:px-6 lg:[container-type:size]">
        {children}
      </div>

      {notice}

      <ul
        aria-label={t('checksLabel')}
        className="grid grid-cols-2 gap-x-4 gap-y-1.5 px-4 pb-4 text-[12.5px] leading-5 sm:flex sm:flex-wrap sm:px-6 sm:pb-[18px]"
      >
        {CHECKS.map((check) => (
          <li
            key={check}
            className={cx(
              'flex items-center gap-[7px]',
              checks[check] === 'pending' ? 'text-paper/65' : 'text-paper/80',
            )}
          >
            <span aria-hidden="true" className={cx('size-[7px] shrink-0', MARKER[checks[check]])} />
            <span>{t(`checks.${check}`)}</span>
            <span className="sr-only">
              {' ('}
              {t(`checkState.${checks[check]}`)}
              {')'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
