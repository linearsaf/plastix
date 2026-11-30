'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type MouseEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { Button } from '@/components/ui/button.tsx';

export interface FilterSheetProps {
  open: boolean;
  onClose: () => void;
  /** Live number of results, shown on the primary button. Filters apply immediately. */
  resultCount: number;
  /** Clears all filters; the button only shows when provided. */
  onReset?: (() => void) | undefined;
  children: ReactNode;
}

/**
 * Phone filter sheet: a native modal `<dialog>` pinned to the bottom with a sticky header and footer.
 * Esc and the back gesture come from the browser; `closedby="any"` adds tap-outside where supported
 * and the click handler is the fallback elsewhere.
 */
export function FilterSheet({ open, onClose, resultCount, onReset, children }: FilterSheetProps) {
  const t = useTranslations('library');
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  // A click whose target is the dialog itself landed on the backdrop: the sheet content fills the rest.
  function handleClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc already closes a modal dialog natively.
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={handleClick}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="sheet-enter sq-dialog m-0 mt-auto max-h-[85dvh] w-full max-w-none flex-col overflow-hidden rounded-b-none! border border-b-0 border-line-strong bg-raised py-0 pr-[env(safe-area-inset-right,0px)] pl-[env(safe-area-inset-left,0px)] text-ink open:flex"
    >
      <header
        data-testid="filter-sheet-header"
        className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-3 border-line border-b bg-raised py-1 pr-2 pl-5"
      >
        <h2
          id={titleId}
          className="text-[17px] leading-6 font-extrabold font-stretch-[110%] tracking-[-0.01em]"
        >
          {t('filters')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('closeFilters')}
          data-squircle={12}
          className="sq-control grid size-11 shrink-0 cursor-pointer place-items-center text-ink-soft hover:bg-paper hover:text-ink"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </header>

      <div
        data-testid="filter-sheet-body"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"
      >
        {children}
      </div>

      <footer
        data-testid="filter-sheet-footer"
        className="sticky bottom-0 z-10 flex shrink-0 items-center gap-2 border-line border-t bg-raised px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        {onReset && (
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={onReset}
            className="h-11 min-h-11 shrink-0"
          >
            {t('resetFilters')}
          </Button>
        )}
        <Button type="button" variant="primary" size="md" onClick={onClose} className="h-11 min-h-11 flex-1">
          {t('showResults', { count: resultCount })}
        </Button>
      </footer>
    </dialog>
  );
}
