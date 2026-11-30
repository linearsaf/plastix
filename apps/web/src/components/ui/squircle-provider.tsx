'use client';

import { useEffect } from 'react';
import { buildSquirclePath, supportsNativeSquircle } from '@/lib/squircle.ts';

/**
 * Progressive-enhancement fallback for Safari/Firefox: applies a superellipse SVG `clip-path`
 * via ResizeObserver + MutationObserver to elements marked with `data-squircle="<px>"` ONLY when
 * native `corner-shape: squircle` is unsupported. Chrome/Edge 139+ stay completely untouched so
 * native box-shadow and focus outlines are never clipped.
 */
export function SquircleProvider() {
  useEffect(() => {
    if (supportsNativeSquircle()) return;
    // The clip-path also cuts off focus outlines drawn outside the element; globals.css moves them inside.
    const root = document.documentElement;
    root.setAttribute('data-squircle-fallback', '');

    const observed = new WeakSet<Element>();
    const apply = (el: HTMLElement) => {
      const r = Number.parseFloat(el.dataset.squircle ?? '16');
      const { width, height } = el.getBoundingClientRect();
      if (width > 0 && height > 0 && Number.isFinite(r)) {
        el.style.clipPath = `path('${buildSquirclePath(width, height, r)}')`;
      }
    };

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) apply(entry.target as HTMLElement);
    });

    const track = (root: ParentNode) => {
      if (root instanceof HTMLElement && root.hasAttribute('data-squircle') && !observed.has(root)) {
        observed.add(root);
        ro.observe(root);
        apply(root);
      }
      for (const node of root.querySelectorAll<HTMLElement>('[data-squircle]')) {
        if (observed.has(node)) continue;
        observed.add(node);
        ro.observe(node);
        apply(node);
      }
    };

    track(document.body);

    const mo = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node instanceof HTMLElement) track(node);
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      ro.disconnect();
      root.removeAttribute('data-squircle-fallback');
    };
  }, []);

  return null;
}
