'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { cx } from '@/lib/cx.ts';

export interface AdminSheetProps {
  open: boolean;
  title: string;
  /** Short context under the title, e.g. the job or order it acts on. */
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A native modal `<dialog>` that sits at the bottom of a phone (thumb reach, beside the printer)
 * and centred on desktop. Focus, the inert page, Esc and the back gesture come from the browser;
 * `closedby="any"` adds tap-outside where supported.
 */
export function AdminSheet({ open, title, subtitle, onClose, children }: AdminSheetProps) {
  const t = useTranslations('adminShared');
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      data-squircle={26}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className={cx(
        'sq-dialog border border-line-strong bg-raised p-0 text-ink shadow-pop',
        'mx-auto mt-auto mb-[max(8px,env(safe-area-inset-bottom))] w-[min(100vw-16px,32rem)] max-h-[calc(100dvh-24px)]',
        'sm:m-auto sm:max-h-[calc(100dvh-64px)]',
      )}
    >
      {open && (
        <div className="flex flex-col gap-5 p-5 sm:p-6">
          <header className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h1
                id={titleId}
                className="text-[19px] leading-6 font-extrabold font-stretch-[110%] tracking-[-0.01em]"
              >
                {title}
              </h1>
              {subtitle && <p className="font-mono text-[12.5px] text-ink-soft">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              aria-label={t('close')}
              data-squircle={12}
              className="sq-control -mt-1 -mr-1 grid size-11 shrink-0 cursor-pointer place-items-center text-ink-soft hover:bg-paper hover:text-ink"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}
