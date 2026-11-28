'use client';

import { ChevronUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type RefObject, useEffect, useState } from 'react';
import { focusRing } from '@/components/ui/tone.ts';
import { cx } from '@/lib/cx.ts';
import type { Item } from '@/lib/workspace/items.ts';
import { itemTone, rupiah } from '@/lib/workspace/view.ts';

export interface MobileSummaryProps {
  item: Item | undefined;
  name: string;
  /** The result block it stands in for: the bar hides while that block is on screen. */
  target: RefObject<HTMLElement | null>;
  className?: string;
}

const MARKER = {
  priced: 'rounded-[3px] bg-ok',
  working: 'rounded-[3px] border border-ink',
  attention: 'rounded-[3px] bg-fail',
  idle: 'rounded-[3px] border border-ink/40',
} as const;

/**
 * Phones only: a fixed-height Glacier Blue bar pinned to the bottom of the screen (clear of the
 * home indicator; the workspace reserves its height) with the selected item's state and price, so
 * the number stays in reach while the settings scroll.
 */
export function MobileSummary({ item, name, target, className }: MobileSummaryProps) {
  const t = useTranslations('workspace');
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const node = target.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setHidden(entry?.isIntersecting ?? false));
    observer.observe(node);
    return () => observer.disconnect();
  }, [target]);

  if (!item) return null;
  const tone = itemTone(item);
  const price =
    item.quote.state === 'done' && item.quote.result.priceIdr !== undefined
      ? `Rp ${rupiah.format(item.quote.result.priceIdr)}`
      : undefined;

  return (
    <div
      aria-hidden={hidden ? true : undefined}
      className={cx(
        'surface-glacier fixed inset-x-0 bottom-0 z-30 border-t border-glacier-border text-ink shadow-pop lg:hidden',
        'pb-[env(safe-area-inset-bottom,0px)] transition-[translate,opacity] duration-(--duration-base) ease-out',
        hidden && 'pointer-events-none translate-y-full opacity-0',
        className,
      )}
    >
      <div className="flex h-16 items-center gap-3 px-4">
        <span aria-hidden="true" className={cx('size-2 shrink-0', MARKER[tone])} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-mono text-[12px] leading-4 text-glacier-ink">{name}</span>
          <span className="text-[12.5px] leading-4 font-semibold text-ink">{t(`list.status.${tone}`)}</span>
        </div>
        {price && (
          <span className="shrink-0 font-mono text-[20px] font-semibold leading-none tabular">{price}</span>
        )}
        <button
          type="button"
          data-squircle={12}
          tabIndex={hidden ? -1 : undefined}
          onClick={() => target.current?.scrollIntoView({ block: 'center' })}
          className={cx(
            'sq-control inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 border border-ink/20 bg-raised/70 px-3 text-[13px] font-semibold text-ink hover:bg-raised active:scale-[0.97]',
            focusRing.glacier,
          )}
        >
          <ChevronUp aria-hidden="true" className="size-4" strokeWidth={1.75} />
          {t('summary.details')}
        </button>
      </div>
    </div>
  );
}
