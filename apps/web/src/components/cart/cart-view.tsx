'use client';

import {
  AlertTriangle,
  Box,
  LoaderCircle,
  Minus,
  Plus,
  RefreshCw,
  Send,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Link } from '@/i18n/navigation.ts';
import { notifyCartChanged } from '@/lib/cart/cart-store.ts';
import { catalogMediaUrl, formatIdr, splitDuration } from '@/lib/library-format.ts';
import type { CartSnapshot } from '@/lib/server/cart.ts';

export interface CartViewProps {
  initialCart?: CartSnapshot;
}

export function CartView({ initialCart }: CartViewProps) {
  const t = useTranslations('cart');
  const locale = useLocale();
  const [cart, setCart] = useState<CartSnapshot | null>(initialCart ?? null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [requoting, setRequoting] = useState<Record<string, 'running' | 'failed'>>({});
  const [reReview, setReReview] = useState<Record<string, 'running' | 'failed'>>({});

  useEffect(() => {
    if (initialCart) return;
    let active = true;
    void fetch('/api/cart')
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as CartSnapshot;
      })
      .then((data) => {
        if (!active) return;
        setCart(
          data ?? {
            items: [],
            itemCount: 0,
            subtotalIdr: 0,
            provisional: true,
            checkoutBlockedReasons: ['empty'],
          },
        );
      })
      .catch(() => {
        if (active) {
          setCart({
            items: [],
            itemCount: 0,
            subtotalIdr: 0,
            provisional: true,
            checkoutBlockedReasons: ['empty'],
          });
        }
      });
    return () => {
      active = false;
    };
  }, [initialCart]);

  /**
   * "Hitung ulang": re-slices an expired upload line on today's profile. The job is queued once,
   * then polled; the price appears when the worker is done (usually within a minute).
   */
  async function requote(id: string) {
    setRequoting((r) => ({ ...r, [id]: 'running' }));
    const fail = () => setRequoting((r) => ({ ...r, [id]: 'failed' }));
    try {
      const start = await fetch(`/api/cart/items/${id}/requote`, { method: 'POST' });
      const { jobId } = (await start.json().catch(() => ({}))) as { jobId?: string };
      if (!start.ok || !jobId) return fail();
      for (let i = 0; i < 90; i += 1) {
        await new Promise((r) => setTimeout(r, 2000));
        const res = await fetch(`/api/cart/items/${id}/requote?jobId=${encodeURIComponent(jobId)}`);
        if (!res.ok) return fail();
        const data = (await res.json()) as { state: 'pending' } | { state: 'done'; cart: CartSnapshot };
        if (data.state === 'done') {
          setCart(data.cart);
          notifyCartChanged(data.cart.itemCount);
          setRequoting(({ [id]: _, ...rest }) => rest);
          return;
        }
      }
      fail();
    } catch {
      fail();
    }
  }

  /** "Minta review ulang": the expired reviewed price goes back to the reviewers. */
  async function requestReview(id: string) {
    setReReview((r) => ({ ...r, [id]: 'running' }));
    try {
      const res = await fetch(`/api/cart/items/${id}/review-request`, { method: 'POST' });
      if (!res.ok) throw new Error('review request failed');
      const next = (await res.json()) as CartSnapshot;
      setCart(next);
      notifyCartChanged(next.itemCount);
      setReReview(({ [id]: _, ...rest }) => rest);
    } catch {
      setReReview((r) => ({ ...r, [id]: 'failed' }));
    }
  }

  async function updateQty(id: string, quantity: number) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/cart/items/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity }),
      });
      if (!res.ok) return;
      const next = (await res.json()) as CartSnapshot;
      setCart(next);
      notifyCartChanged(next.itemCount);
    } finally {
      setBusyId(null);
    }
  }

  async function removeItem(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/cart/items/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      const next = (await res.json()) as CartSnapshot;
      setCart(next);
      notifyCartChanged(next.itemCount);
    } finally {
      setBusyId(null);
    }
  }

  const blocked = Boolean(cart && cart.checkoutBlockedReasons.length > 0);
  const hasReviewHold = cart?.checkoutBlockedReasons.includes('needs_review') ?? false;
  const hasExpiredHold = cart?.checkoutBlockedReasons.includes('quote_expired') ?? false;
  const hasRejectedHold = cart?.checkoutBlockedReasons.includes('rejected') ?? false;
  const hasColourHold = cart?.checkoutBlockedReasons.includes('colour_unavailable') ?? false;

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-8 sm:px-10">
      <div className="border-line border-b pb-5">
        <h1 className="display text-[32px] leading-tight text-ink sm:text-[40px]">{t('title')}</h1>
        <p className="mt-1.5 text-[15px] text-ink-soft">{t('lede')}</p>
      </div>

      {!cart ? (
        <div className="flex items-center justify-center py-20 text-ink-soft">
          <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
        </div>
      ) : cart.items.length === 0 ? (
        <div
          data-squircle={24}
          className="sq-tile flex flex-col items-center justify-center gap-3 border border-line bg-raised px-6 py-16 text-center"
        >
          <ShoppingBag className="size-8 text-ink-soft" strokeWidth={1.5} aria-hidden="true" />
          <h2 className="display text-[22px] text-ink">{t('emptyTitle')}</h2>
          <p className="max-w-[44ch] text-[14.5px] text-ink-soft">{t('emptyBody')}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            <Button href="/library" variant="primary" size="md">
              {t('browseLibrary')}
            </Button>
            <Button href="/unggah" variant="secondary" size="md">
              {t('uploadModel')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          <ul className="flex flex-col gap-4">
            {cart.items.map((item) => {
              const title = locale === 'en' && item.titleEn ? item.titleEn : item.title;
              const dur = splitDuration(item.printTimeSeconds * item.quantity);
              const disabled = busyId === item.id;
              return (
                <li
                  key={item.id}
                  data-squircle={20}
                  className="sq-tile flex flex-col gap-4 border border-line bg-raised p-4 sm:flex-row sm:items-center"
                >
                  <div className="size-20 shrink-0 overflow-hidden border border-line bg-paper">
                    {item.thumbnailKey ? (
                      // biome-ignore lint/performance/noImgElement: served from catalog media route
                      <img
                        src={catalogMediaUrl(item.thumbnailKey)}
                        alt={title}
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center bg-glacier/15 text-ink-soft">
                        <Box className="size-6" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="sq-badge border border-line bg-paper px-1.5 py-0.5 font-mono text-[10.5px] text-ink-soft uppercase">
                        {item.itemType === 'UPLOAD_PRINT' ? t('uploadLabel') : t('libraryLabel')}
                      </span>
                      {item.needsReview && (
                        <span className="sq-badge border border-fail/30 bg-fail/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-fail">
                          {t('needsReviewBadge')}
                        </span>
                      )}
                      {item.colourUnavailable && (
                        <span className="sq-badge border border-fail/30 bg-fail/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-fail">
                          {t('colourUnavailableBadge')}
                        </span>
                      )}
                      {item.rejected && (
                        <span className="sq-badge border border-fail/30 bg-fail/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-fail">
                          {t('rejectedBadge')}
                        </span>
                      )}
                      {item.quoteExpired && (
                        <span className="sq-badge border border-fail/30 bg-fail/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-fail">
                          {t('expiredBadge')}
                        </span>
                      )}
                    </div>

                    {item.slug ? (
                      <Link
                        href={{ pathname: '/library/[slug]', params: { slug: item.slug } }}
                        className="mt-1 inline-block text-[16px] font-semibold text-ink hover:text-racing"
                      >
                        {title}
                      </Link>
                    ) : (
                      <p className="mt-1 text-[16px] font-semibold text-ink">{title}</p>
                    )}

                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-ink-soft">
                      <span className="font-mono font-medium text-ink">{item.materialName}</span>
                      <span>·</span>
                      <span>{item.presetName}</span>
                      {item.filamentName && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1.5">
                            {item.filamentHex && (
                              <span
                                aria-hidden="true"
                                className="inline-block size-3 rounded-xs border border-line"
                                style={{ backgroundColor: item.filamentHex }}
                              />
                            )}
                            {item.filamentName}
                          </span>
                        </>
                      )}
                    </div>

                    {item.rejected && item.rejectionReason && (
                      <p className="mt-1.5 text-[13px] text-fail">
                        {t('rejectedReason', { reason: item.rejectionReason })}
                      </p>
                    )}

                    {!item.needsReview && !item.rejected && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[12px] text-ink-soft">
                        <span>{t('weight', { weight: Math.round(item.weightG * item.quantity) })}</span>
                        <span>{t('duration', dur)}</span>
                      </div>
                    )}

                    {item.quoteExpired && item.itemType === 'UPLOAD_PRINT' && !item.priceOverridden && (
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <Button
                          variant="secondary"
                          loading={requoting[item.id] === 'running'}
                          onClick={() => void requote(item.id)}
                        >
                          <RefreshCw aria-hidden="true" />
                          {t('requote')}
                        </Button>
                        <span role="status" className="text-[12.5px] text-ink-soft">
                          {requoting[item.id] === 'running'
                            ? t('requoteRunning')
                            : requoting[item.id] === 'failed'
                              ? t('requoteFailed')
                              : ''}
                        </span>
                      </div>
                    )}

                    {item.priceOverridden && item.quoteExpired && (
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <Button
                          variant="secondary"
                          loading={reReview[item.id] === 'running'}
                          onClick={() => void requestReview(item.id)}
                        >
                          <Send aria-hidden="true" />
                          {t('requestReview')}
                        </Button>
                        <span role="status" className="text-[12.5px] text-ink-soft">
                          {reReview[item.id] === 'failed' ? t('requestReviewFailed') : t('requestReviewHint')}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                    <p className="font-mono text-[16px] font-bold text-ink">
                      {item.rejected
                        ? t('rejectedPrice')
                        : item.needsReview
                          ? t('reviewPricePending')
                          : `Rp ${formatIdr(item.linePriceIdr)}`}
                    </p>

                    <div className="flex items-center gap-2">
                      <div className="sq-control inline-flex items-center border border-line bg-paper">
                        <button
                          type="button"
                          aria-label={`${t('quantity')} -`}
                          disabled={disabled || item.quantity <= 1}
                          onClick={() => void updateQty(item.id, item.quantity - 1)}
                          className="flex size-8 cursor-pointer items-center justify-center text-ink disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Minus className="size-3.5" aria-hidden="true" />
                        </button>
                        <span className="min-w-8 text-center font-mono text-[13px] font-semibold text-ink">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`${t('quantity')} +`}
                          disabled={disabled}
                          onClick={() => void updateQty(item.id, item.quantity + 1)}
                          className="flex size-8 cursor-pointer items-center justify-center text-ink disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-label={t('remove')}
                        disabled={disabled}
                        onClick={() => void removeItem(item.id)}
                        className="inline-flex size-8 cursor-pointer items-center justify-center border border-line bg-paper text-ink-soft hover:border-fail hover:text-fail"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <aside
            data-squircle={24}
            className="sq-tile flex h-fit flex-col gap-4 border border-line bg-raised p-5 lg:sticky lg:top-20"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-[12px] tracking-[0.06em] text-ink-soft uppercase">
                {t('subtotal')}
              </span>
              <span data-testid="cart-subtotal" className="font-mono text-[24px] font-bold text-ink">
                Rp {formatIdr(cart.subtotalIdr)}
              </span>
            </div>

            {cart.provisional && (
              <p className="text-[12.5px] leading-relaxed text-ink-soft">{t('provisionalNote')}</p>
            )}

            {(hasReviewHold || hasExpiredHold || hasRejectedHold || hasColourHold) && (
              <div
                role="alert"
                className="flex items-start gap-2 border border-fail/30 bg-fail/10 px-3 py-2.5 text-[12.5px] leading-relaxed text-fail"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  {hasReviewHold && <p>{t('blockedNeedsReview')}</p>}
                  {hasExpiredHold && <p>{t('blockedQuoteExpired')}</p>}
                  {hasRejectedHold && <p>{t('blockedRejected')}</p>}
                  {hasColourHold && <p>{t('blockedColourUnavailable')}</p>}
                </div>
              </div>
            )}

            {blocked ? (
              <Button type="button" variant="primary" size="lg" disabled className="w-full">
                {t('checkout')}
              </Button>
            ) : (
              <Button href="/checkout" variant="primary" size="lg" className="w-full">
                {t('checkout')}
              </Button>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
