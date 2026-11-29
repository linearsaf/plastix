'use client';

import { RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { notifyCartChanged } from '@/lib/cart/cart-store.ts';

type Result = { added: number; skipped: Array<{ title: string; reason: string }> };

/** "Pesan lagi" (PRD §8): the order's lines go back into the cart; uploads wait for a fresh quote. */
export function ReorderButton({ orderNumber }: { orderNumber: string }) {
  const t = useTranslations('order.reorder');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reorder() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/reorder`, { method: 'POST' });
      const data = (await res.json().catch(() => null)) as (Result & { reason?: string }) | null;
      if (!res.ok || !data) {
        setError(
          t.has(`errors.${data?.reason}`) ? t(`errors.${data?.reason}` as never) : t('errors.generic'),
        );
        return;
      }
      setResult(data);
      const cart = await fetch('/api/cart').then((r) => (r.ok ? r.json() : null));
      if (cart && typeof cart.itemCount === 'number') notifyCartChanged(cart.itemCount);
    } catch {
      setError(t('errors.generic'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      {!result && (
        <Button variant="primary" loading={busy} onClick={() => void reorder()}>
          <RotateCcw aria-hidden="true" />
          {t('button')}
        </Button>
      )}
      {result && (
        <div
          role="status"
          className="flex max-w-[26rem] flex-col items-start gap-2 text-[14px] sm:items-end sm:text-right"
        >
          <p className="font-medium text-ink">{t('added', { count: result.added })}</p>
          {result.skipped.length > 0 && (
            <ul className="flex flex-col gap-0.5 text-[13px] text-ink-soft">
              {result.skipped.map((s) => (
                <li key={`${s.title}-${s.reason}`}>
                  {s.title}: {t(`reasons.${s.reason}` as never)}
                </li>
              ))}
            </ul>
          )}
          {result.added > 0 && (
            <Button variant="secondary" href="/keranjang">
              {t('openCart')}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-[13px] font-medium text-fail">
          {error}
        </p>
      )}
    </div>
  );
}
