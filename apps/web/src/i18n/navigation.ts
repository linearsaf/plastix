import { createNavigation } from 'next-intl/navigation';
import type { ComponentProps } from 'react';
import { type AppPathname, routing, type StaticPathname } from './routing.ts';

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);

/** A link target the router knows: a registered pathname, or `{ pathname, query }`. */
export type AppHref = ComponentProps<typeof Link>['href'];

/** Resolve `usePathname()` (including dynamic routes) into a concrete `AppHref`. */
export function resolveCurrentHref(
  pathname: AppPathname,
  params?: string | { slug?: string | undefined; orderNumber?: string | undefined },
): AppHref {
  const slug = typeof params === 'string' ? params : params?.slug;
  const orderNumber = typeof params === 'string' ? undefined : params?.orderNumber;
  if (pathname === '/library/[slug]') {
    return slug ? { pathname, params: { slug } } : '/library';
  }
  if (pathname === '/pesanan/[orderNumber]') {
    return orderNumber ? { pathname, params: { orderNumber } } : '/lacak';
  }
  if (pathname === '/admin/orders/[orderNumber]') {
    return orderNumber ? { pathname, params: { orderNumber } } : '/admin/orders';
  }
  return pathname satisfies StaticPathname;
}
