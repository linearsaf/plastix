'use client';

import { Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type DragEvent, type ReactNode, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { cx } from '@/lib/cx.ts';
import { RightsCheck } from './rights-check.tsx';

export function carriesFiles(event: DragEvent<HTMLElement>) {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

/** Drag-and-drop handlers with a depth counter, so child elements do not flicker the outline. */
export function useFileDrop(onFiles: (files: File[]) => void, enabled: boolean) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const handlers = {
    onDragEnter(event: DragEvent<HTMLElement>) {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth.current += 1;
      setDragging(true);
    },
    onDragOver(event: DragEvent<HTMLElement>) {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = enabled ? 'copy' : 'none';
    },
    onDragLeave(event: DragEvent<HTMLElement>) {
      if (!carriesFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    },
    onDrop(event: DragEvent<HTMLElement>) {
      depth.current = 0;
      setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length === 0) return;
      event.preventDefault();
      if (enabled) onFiles(files);
    },
  };
  return { dragging, handlers };
}

export interface DropzoneProps {
  rightsConfirmed: boolean;
  onRightsChange: (checked: boolean) => void;
  onFiles: (files: File[]) => void;
  onChooseFile: () => void;
  /** Files handed over from the homepage, waiting for the rights box. */
  waiting?: readonly string[];
  /** A file being read. */
  reading?: string | undefined;
  /** Why the last file was not accepted (already a message). */
  notice?: ReactNode;
  className?: string;
}

/**
 * The empty workspace: the neutral stage becomes one drop target. The rights statement sits right
 * above the button, and until it is ticked the button is disabled and drops are refused, with the
 * reason in plain words beside it.
 */
export function Dropzone({
  rightsConfirmed,
  onRightsChange,
  onFiles,
  onChooseFile,
  waiting = [],
  reading,
  notice,
  className,
}: DropzoneProps) {
  const t = useTranslations('workspace.drop');
  const tRights = useTranslations('workspace.rights');
  const hintId = useId();
  const { dragging, handlers } = useFileDrop(onFiles, rightsConfirmed);

  return (
    <section
      aria-label={t('label')}
      aria-busy={reading ? true : undefined}
      {...handlers}
      className={cx(
        'stage-neutral flex min-h-[min(100vw,560px)] min-w-0 flex-col text-paper outline-2 outline-transparent -outline-offset-8',
        'transition-[outline-color] duration-(--duration-fast) ease-out',
        dragging && (rightsConfirmed ? 'outline-dashed outline-chartreuse' : 'outline-dashed outline-coral'),
        className,
      )}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10 text-center sm:px-10">
        <span
          aria-hidden="true"
          className="grid size-16 place-items-center border border-dashed border-chartreuse/60 text-chartreuse"
        >
          <Upload className="size-6" strokeWidth={1.5} />
        </span>
        <div className="flex flex-col gap-2">
          <h2 className="text-[26px] leading-none font-extrabold font-stretch-[120%] tracking-[-0.035em] text-balance">
            {dragging && rightsConfirmed ? (
              t('release')
            ) : (
              <>
                {/* Touch screens pick a file; dragging is for a pointer. */}
                <span className="pointer-coarse:hidden">{t('title')}</span>
                <span className="hidden pointer-coarse:inline">{t('titleTouch')}</span>
              </>
            )}
          </h2>
          <p className="font-mono text-[12px] leading-[1.45] tracking-[0.02em] text-paper/85">
            {t('formats')}
          </p>
        </div>

        <div className="flex w-full max-w-[460px] flex-col items-stretch gap-4 border border-paper/20 bg-forest/35 px-4 py-4 text-left sm:px-5">
          <RightsCheck checked={rightsConfirmed} onChange={onRightsChange} describedBy={hintId} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button
              variant="primary"
              tone="dark"
              size="lg"
              disabled={!rightsConfirmed}
              aria-describedby={hintId}
              onClick={onChooseFile}
            >
              {t('choose')}
            </Button>
            <p id={hintId} className="min-w-0 flex-1 basis-48 text-[12.5px] leading-[1.45] text-paper/85">
              {rightsConfirmed ? null : tRights('required')}
            </p>
          </div>
          {waiting.length > 0 && !rightsConfirmed && (
            <p className="border-t border-paper/16 pt-3 text-[12.5px] leading-[1.45] text-paper">
              {t('waiting', { names: waiting.join(', ') })}
            </p>
          )}
        </div>

        <div aria-live="polite" className="min-h-5 text-[12.5px] leading-5">
          {reading && (
            <span className="inline-flex items-center gap-2 font-mono text-[12px]">
              <span aria-hidden="true" className="relative h-px w-16 overflow-hidden bg-paper/25">
                <span className="absolute inset-y-0 left-0 w-1/3 animate-[stage-scan_1100ms_var(--ease-out)_infinite] bg-chartreuse" />
              </span>
              {t('reading', { name: reading })}
            </span>
          )}
        </div>
        {notice}
      </div>
    </section>
  );
}
