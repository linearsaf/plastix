import { createNavigation } from 'next-intl/navigation';
import type { ComponentProps } from 'react';
import { type AppPathname, routing, type StaticPathname } from './routing.ts';

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);

/** A link target the router knows: a registered pathname, or `{ pathname, query }`. */
export type AppHref = ComponentProps<typeof Link>['href'];

/** Resolve `usePathname()` (including dynamic routes) into a concrete `AppHref`. */
export function resolveCurrentHref(pathname: AppPathname, slug?: string): AppHref {
  if (pathname === '/library/[slug]') {
    return slug ? { pathname, params: { slug } } : '/library';
  }
  return pathname satisfies StaticPathname;
}
