'use client';

import { ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button.tsx';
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
}

/**
 * Phones only: the same primary action as the configurator, pinned to the bottom edge (clear of
 * the home indicator) while the in-card button is off screen. Hidden, it is inert and removed from
 * the accessibility tree, so the page keeps one reachable "Tambah ke keranjang" button at a time.
 */
export function StickyBuyBar({ priceLabel, onAdd, loading, disabled, visible }: StickyBuyBarProps) {
  const t = useTranslations('library.detail');
  return (
    <div
      data-testid="sticky-buy-bar"
      inert={!visible}
      aria-hidden={visible ? undefined : true}
      className={cx(
        'fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-line border-t bg-raised px-4 pt-3 shadow-pop lg:hidden',
        'pb-[calc(12px+env(safe-area-inset-bottom,0px))]',
        'transition-[translate,opacity] duration-(--duration-base) ease-out',
        !visible && 'pointer-events-none translate-y-full opacity-0 motion-reduce:translate-y-0',
      )}
    >
      <p className="min-w-0 truncate font-mono text-[20px] leading-none font-bold text-ink">{priceLabel}</p>
      <Button
        type="button"
        variant="primary"
        size="lg"
        disabled={disabled}
        loading={loading}
        onClick={onAdd}
        className="ml-auto"
      >
        <ShoppingBag className="size-4" aria-hidden="true" />
        {loading ? t('adding') : t('addToCart')}
      </Button>
    </div>
  );
}
