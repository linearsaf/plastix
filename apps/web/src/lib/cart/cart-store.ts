'use client';

import { useEffect, useState } from 'react';
import type { CartSnapshot } from '@/lib/server/cart.ts';

const CART_EVENT = 'plastix:cart-changed';

export function notifyCartChanged(count?: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<{ count?: number | undefined }>(CART_EVENT, { detail: { count } }));
}

export async function fetchCartCount(signal?: AbortSignal): Promise<number> {
  if (typeof fetch !== 'function') return 0;
  try {
    const res = await fetch('/api/cart', { signal: signal ?? null });
    if (!res.ok) return 0;
    const data = (await res.json()) as Partial<CartSnapshot>;
    return typeof data.itemCount === 'number' ? data.itemCount : 0;
  } catch {
    return 0;
  }
}

export function useCartCount(): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetchCartCount(controller.signal).then(setCount);

    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ count?: number | undefined }>).detail;
      if (typeof detail?.count === 'number') {
        setCount(detail.count);
      } else {
        void fetchCartCount(controller.signal).then(setCount);
      }
    };
    window.addEventListener(CART_EVENT, onChange);
    return () => {
      controller.abort();
      window.removeEventListener(CART_EVENT, onChange);
    };
  }, []);

  return count;
}
