'use client';

import { Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '@/lib/cx.ts';
import { CHECKS, type Check, type CheckState } from '@/lib/model-state.ts';

export type StageMode = 'light' | 'dark';

const MARKER: Record<StageMode, Record<CheckState, string>> = {
  light: {
    pass: 'bg-ok',
    pending: 'border border-current/45',
    fail: 'bg-fail',
  },
  dark: {
    pass: 'bg-ok-dark',
    pending: 'border border-current/45',
    fail: 'bg-fail-dark',
  },
};

export interface StageFrameProps extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'className'> {
  /** The plate. */
  children: ReactNode;
  /** Opens the workbench's file picker. */
  onChooseFile: () => void;
  /** Second label line: what sits on the plate ("Contoh · stand-hp-meja.stl"). */
  fileLabel: string;
  checks: Record<Check, CheckState>;
  /** Light Studio (default) or Cool Dark stage surface. */
  stageMode?: StageMode;
  /** Switches between Light Studio and Cool Dark stage modes. */
  onStageModeChange?: (mode: StageMode) => void;
  /** Messages about the model on the plate (an error, colour notes), between the plate and the checks. */
  notice?: ReactNode;
  /** A secondary action under the drop hint ("Coba file contoh multi-warna"). */
  action?: ReactNode;
  /** A file is being dragged over the stage. */
  dragging?: boolean;
  className?: string | undefined;
}

/**
 * The Light Studio / Cool Dark stage around the P1S plate: CNC corner brackets, printer HUD,
 * Light/Dark switcher, dashed dropzone button, and six validation checks.
 */
export function StageFrame({
  children,
  onChooseFile,
  fileLabel,
  checks,
  stageMode = 'light',
  onStageModeChange,
  notice,
  action,
  dragging = false,
  className,
  ...section
}: StageFrameProps) {
  const t = useTranslations('home.stage');
  const highlight = (chunks: ReactNode) => (
    <span
      className={cx(
        'whitespace-nowrap font-semibold',
        stageMode === 'light' ? 'text-racing' : 'text-glacier',
      )}
    >
      {chunks}
    </span>
  );

  return (
    <section
      aria-label={t('label')}
      data-squircle={32}
      data-stage-mode={stageMode}
      data-dragging={dragging ? 'true' : undefined}
      {...section}
      className={cx(
        'sq-stage relative flex min-w-0 flex-col shadow-card transition-colors duration-(--duration-base)',
        'outline-2 outline-transparent -outline-offset-8',
        stageMode === 'light' ? 'stage-light' : 'stage-dark',
        dragging &&
          (stageMode === 'light' ? 'outline-dashed outline-racing' : 'outline-dashed outline-glacier'),
        className,
      )}
    >
      {/* Subtle CNC/CAD Corner L-Brackets */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-4 left-4 size-3 border-current border-t border-l opacity-20"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-4 right-4 size-3 border-current border-t border-r opacity-20"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-4 left-4 size-3 border-current border-b border-l opacity-20"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-4 bottom-4 size-3 border-current border-r border-b opacity-20"
      />

      {/* Stage Header HUD */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-5 pt-5 sm:px-7 sm:pt-6">
        <div className="flex min-w-0 flex-col gap-1 font-mono text-[11.5px] leading-[1.45] tracking-[0.04em]">
          <p className="opacity-80 md:hidden">{t.rich('printerShort', { hl: highlight })}</p>
          <p className="hidden opacity-80 md:block">{t.rich('printer', { hl: highlight })}</p>
          <p className="tracking-normal opacity-60 [overflow-wrap:anywhere]">{fileLabel}</p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {onStageModeChange && (
              <fieldset
                aria-label={t('modeLabel')}
                data-squircle={10}
                className="sq-mark m-0 inline-flex items-center border-0 bg-current/10 p-0.5 text-[11px] font-medium"
              >
                <button
                  type="button"
                  data-squircle={8}
                  aria-pressed={stageMode === 'light'}
                  onClick={() => onStageModeChange('light')}
                  className={cx(
                    'sq-badge cursor-pointer px-2.5 py-1 transition focus-visible:outline-glacier-deep',
                    stageMode === 'light' ? 'bg-raised text-ink shadow-sm' : 'opacity-70 hover:opacity-100',
                  )}
                >
                  {t('modeLight')}
                </button>
                <button
                  type="button"
                  data-squircle={8}
                  aria-pressed={stageMode === 'dark'}
                  onClick={() => onStageModeChange('dark')}
                  className={cx(
                    'sq-badge cursor-pointer px-2.5 py-1 transition focus-visible:outline-glacier',
                    stageMode === 'dark'
                      ? 'bg-glacier font-semibold text-ink shadow-sm'
                      : 'opacity-70 hover:opacity-100',
                  )}
                >
                  {t('modeDark')}
                </button>
              </fieldset>
            )}

            <button
              type="button"
              data-squircle={12}
              onClick={onChooseFile}
              className={cx(
                'sq-control inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 border-[1.5px] border-dashed border-glacier-deep bg-raised px-3.5 text-[12.5px] font-semibold leading-none text-ink',
                'transition-colors duration-(--duration-fast) ease-out hover:border-racing focus-visible:outline-glacier-deep',
                dragging && 'border-racing',
              )}
            >
              <Upload aria-hidden="true" className="size-3.5 text-racing" strokeWidth={2} />
              <span className="md:hidden">{t('dropHintShort')}</span>
              <span className="hidden md:inline">{t('dropHint')}</span>
            </button>
          </div>
          {action}
        </div>
      </div>

      {/* From lg the stage height is set by the layout, so the plate sizes to both axes (cq units). */}
      <div className="grid min-h-0 flex-1 place-items-center px-4 py-4 sm:px-6 lg:[container-type:size]">
        {children}
      </div>

      {notice}

      <ul
        aria-label={t('checksLabel')}
        className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-current/10 border-t px-5 py-4 font-mono text-[11.5px] leading-5 sm:flex sm:flex-wrap sm:justify-between sm:px-7"
      >
        {CHECKS.map((check) => (
          <li
            key={check}
            className={cx(
              'flex items-center gap-2',
              checks[check] === 'pending' ? 'opacity-65' : 'opacity-85',
            )}
          >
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
          </li>
        ))}
      </ul>
    </section>
  );
}
