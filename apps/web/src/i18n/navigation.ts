import { createNavigation } from 'next-intl/navigation';
import type { ComponentProps } from 'react';
import { routing } from './routing.ts';

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);

/** A link target the router knows: a registered pathname, or `{ pathname, query }`. */
export type AppHref = ComponentProps<typeof Link>['href'];
