'use client';

import { Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DragEvent, ReactNode } from 'react';
import { cx } from '@/lib/cx.ts';

const CHECKS = ['fileValid', 'watertight', 'fitsPlate', 'detail', 'material', 'sliced'] as const;

const highlight = (chunks: ReactNode) => <span className="whitespace-nowrap text-chartreuse">{chunks}</span>;

export interface StageFrameProps {
  /** The plate itself: `PlateFallback` now, `PlateStage` from Task 5. */
  children: ReactNode;
  /** Opens the workbench's file picker. */
  onChooseFile: () => void;
  /** A model file dropped anywhere on the stage. */
  onFile: (file: File) => void;
  className?: string;
}

/**
 * The plum stage around the plate: printer label, drop hint, and the six automatic checks.
 * The whole stage accepts a dropped file, so a drop never makes the browser open the file.
 */
export function StageFrame({ children, onChooseFile, onFile, className }: StageFrameProps) {
  const t = useTranslations('home.stage');

  function handleDragOver(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    const file = event.dataTransfer.files[0];
    if (!file) return;
    event.preventDefault();
    onFile(file);
  }

  return (
    <section
      aria-label={t('label')}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={cx('flex min-w-0 flex-col bg-plum text-paper', className)}
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-[18px]">
        <div className="flex min-w-0 flex-col gap-1 font-mono text-[12px] leading-[1.45] tracking-[0.04em] text-paper/70">
          {/* Phones get the short label so it sits on one line beside the button. */}
          <p className="md:hidden">{t.rich('printerShort', { hl: highlight })}</p>
          <p className="hidden md:block">{t.rich('printer', { hl: highlight })}</p>
          <p className="tracking-normal">{t('sample')}</p>
        </div>
        <button
          type="button"
          onClick={onChooseFile}
          className={cx(
            'inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 border border-chartreuse/60 border-dashed px-3 text-[13px] font-semibold leading-none',
            'transition-[border-color,background-color] duration-(--duration-fast) ease-out',
            'hover:border-chartreuse hover:bg-chartreuse/10 focus-visible:outline-chartreuse',
          )}
        >
          <Upload aria-hidden="true" className="size-4" strokeWidth={1.75} />
          <span className="md:hidden">{t('dropHintShort')}</span>
          <span className="hidden md:inline">{t('dropHint')}</span>
        </button>
      </div>

      {/* From lg the stage height is set by the layout, so the plate sizes to both axes (cq units). */}
      <div className="grid min-h-0 flex-1 place-items-center px-4 py-3 sm:px-6 lg:[container-type:size]">
        {children}
      </div>

      <ul
        aria-label={t('checksLabel')}
        className="grid grid-cols-2 gap-x-4 gap-y-1.5 px-4 pb-4 text-[12.5px] leading-5 text-paper/80 sm:flex sm:flex-wrap sm:px-6 sm:pb-[18px]"
      >
        {CHECKS.map((check) => (
          <li key={check} className="flex items-center gap-[7px]">
            <span aria-hidden="true" className="size-[7px] shrink-0 bg-chartreuse" />
            {t(`checks.${check}`)}
          </li>
        ))}
      </ul>
    </section>
  );
}
