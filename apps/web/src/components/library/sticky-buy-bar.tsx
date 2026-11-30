'use client';

import { Check, ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button.tsx';
import { Link } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';

export interface StickyBuyBarProps {
  /** The formatted line total, owned by the configurator. */
  priceLabel: string;
  /** The configurator's own add-to-cart handler. */
  onAdd: () => void;
  loading: boolean;
  disabled: boolean;
  /** Shown while the configurator's primary CTA is out of view. */
  visible: boolean;
  /** Short-lived result of the last add, shown because the configurator's own notice is off screen. */
  status?: 'idle' | 'added' | 'error' | undefined;
  errorText?: string | undefined;
}

/**
 * Phones only: the same primary action as the configurator, pinned to the bottom edge (clear of
 * the home indicator) while the in-card button is off screen. Hidden, it is inert and removed from
 * the accessibility tree, so the page keeps one reachable "Tambah ke keranjang" button at a time.
 * The outcome texts here are visual only (`aria-hidden`): the configurator's own `role="status"` and
 * `role="alert"` regions stay the single place an add is announced.
 */
export function StickyBuyBar({
  priceLabel,
  onAdd,
  loading,
  disabled,
  visible,
  status = 'idle',
  errorText,
}: StickyBuyBarProps) {
  const t = useTranslations('library.detail');
  const added = status === 'added';
  const failed = status === 'error' && Boolean(errorText);
  return (
    <div
      data-testid="sticky-buy-bar"
      inert={!visible}
      aria-hidden={visible ? undefined : true}
      className={cx(
        'fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-line border-t bg-raised pt-3 shadow-pop lg:hidden',
        // Fixed bars skip the body's safe-area padding: clear the home indicator and a landscape notch here.
        'pr-[max(16px,env(safe-area-inset-right,0px))] pb-[calc(12px+env(safe-area-inset-bottom,0px))] pl-[max(16px,env(safe-area-inset-left,0px))]',
        'transition-[translate,opacity] duration-(--duration-base) ease-out',
        !visible && 'pointer-events-none translate-y-full opacity-0 motion-reduce:translate-y-0',
      )}
    >
      {added ? (
        <>
          <span
            aria-hidden="true"
            className="inline-flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-ink"
          >
            <Check className="size-4 shrink-0 text-ok" />
            {t('addedShort')}
          </span>
          <Link
            href="/keranjang"
            data-squircle={12}
            className="sq-control ml-auto inline-flex min-h-11 shrink-0 items-center border border-line-strong bg-paper px-4 font-mono text-[13px] font-semibold whitespace-nowrap text-ink hover:border-ink"
          >
            {t('viewCart')}
          </Link>
        </>
      ) : (
        <>
          {failed ? (
            <p
              aria-hidden="true"
              className="line-clamp-2 min-w-0 flex-1 text-[12.5px] leading-snug font-medium text-fail"
            >
              {errorText}
            </p>
          ) : (
            <p className="shrink-0 font-mono text-[17px] leading-none font-bold whitespace-nowrap text-ink min-[400px]:text-[20px]">
              {priceLabel}
            </p>
          )}
          <Button
            type="button"
            variant="primary"
            size="lg"
            disabled={disabled}
            loading={loading}
            onClick={onAdd}
            className="ml-auto min-w-0 px-4! text-[14px]! max-[399px]:[&>span:first-child>svg]:hidden min-[400px]:text-[15px]!"
          >
            <ShoppingBag className="size-4" aria-hidden="true" />
            {loading ? t('adding') : t('addToCart')}
          </Button>
        </>
      )}
    </div>
  );
}
