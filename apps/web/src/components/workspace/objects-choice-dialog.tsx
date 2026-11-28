'use client';

import { Layers, SplitSquareHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { cx } from '@/lib/cx.ts';

export type ObjectsChoice = 'split' | 'together';

export interface ObjectsChoiceDialogProps {
  /** The file waiting for the choice; the dialog is open while set. */
  pending?: { name: string; count: number } | undefined;
  onChoose: (choice: ObjectsChoice) => void;
  /** Esc, the back gesture or "Batal": the file is not added. */
  onCancel: () => void;
}

function Option({
  icon,
  title,
  hint,
  autoFocus,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  autoFocus?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-squircle={14}
      onClick={onClick}
      // biome-ignore lint/a11y/noAutofocus: the native dialog moves focus to its primary choice.
      autoFocus={autoFocus}
      className={cx(
        'sq-tile flex min-h-[72px] w-full cursor-pointer items-start gap-3 border border-line bg-raised px-4 py-3.5 text-left text-ink',
        'transition-[background-color,box-shadow,border-color] duration-(--duration-fast) ease-out',
        'hover:border-glacier-deep hover:shadow-pop focus-visible:outline-glacier-deep active:scale-[0.99]',
      )}
    >
      <span aria-hidden="true" className="mt-0.5 shrink-0 [&_svg]:size-5">
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-[15px] leading-5 font-bold">{title}</span>
        <span className="text-[13px] leading-[1.45] text-ink-soft">{hint}</span>
      </span>
    </button>
  );
}

/**
 * A 3MF with several objects: print them as separate items or together on one plate. A native
 * modal `<dialog>`: focus, the inert page, Esc and the back gesture come from the browser. A click
 * decides; a close the page did not ask for (Esc, back) cancels.
 */
export function ObjectsChoiceDialog({ pending, onChoose, onCancel }: ObjectsChoiceDialogProps) {
  const t = useTranslations('workspace.objects');
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const open = pending !== undefined;
  const decided = useRef(false);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      decided.current = false;
      node.showModal();
    }
    if (!open && node.open) node.close();
  }, [open]);

  function decide(choice: ObjectsChoice | 'cancel') {
    decided.current = true;
    if (choice === 'cancel') onCancel();
    else onChoose(choice);
  }

  function handleClose() {
    if (decided.current) return;
    decided.current = true;
    onCancel();
  }

  return (
    <dialog
      ref={dialog}
      data-squircle={26}
      aria-labelledby={titleId}
      onClose={handleClose}
      className={cx(
        'sq-dialog m-auto w-[min(100vw-32px,460px)] border border-line-strong bg-raised p-0 text-ink shadow-pop',
        'overscroll-contain backdrop:bg-ink/40 backdrop:backdrop-blur-[4px]',
      )}
    >
      {pending && (
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-col gap-1.5">
            <h1
              id={titleId}
              className="text-[22px] leading-[1.1] font-extrabold font-stretch-[112%] tracking-[-0.02em] [overflow-wrap:anywhere]"
            >
              {t('title', { name: pending.name, count: pending.count })}
            </h1>
            <p className="text-[14px] leading-5 text-ink-soft">{t('body')}</p>
          </div>
          <div className="flex flex-col gap-2">
            <Option
              icon={<SplitSquareHorizontal strokeWidth={1.75} />}
              title={t('split')}
              hint={t('splitHint')}
              autoFocus
              onClick={() => decide('split')}
            />
            <Option
              icon={<Layers strokeWidth={1.75} />}
              title={t('together')}
              hint={t('togetherHint')}
              onClick={() => decide('together')}
            />
          </div>
          <button
            type="button"
            onClick={() => decide('cancel')}
            className="min-h-11 cursor-pointer self-end px-2 text-[14px] font-semibold text-ink underline decoration-transparent decoration-2 underline-offset-[5px] transition-[text-decoration-color] duration-(--duration-fast) ease-out hover:decoration-glacier-deep focus-visible:outline-glacier-deep"
          >
            {t('cancel')}
          </button>
        </div>
      )}
    </dialog>
  );
}
