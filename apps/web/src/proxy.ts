import { getSessionCookie } from 'better-auth/cookies';
import { type NextRequest, NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { getPathname } from './i18n/navigation.ts';
import { routing, type StaticPathname } from './i18n/routing.ts';

const handleI18n = createMiddleware(routing);

/** Pages that need an account. The page itself checks the session; this only saves a round trip. */
const PROTECTED: StaticPathname[] = ['/akun', '/admin', '/checkout'];

function protectedLocale(pathname: string): (typeof routing.locales)[number] | null {
  for (const locale of routing.locales) {
    for (const href of PROTECTED) {
      const external = getPathname({ locale, href });
      if (pathname === external || pathname.startsWith(`${external}/`)) return locale;
    }
  }
  if (pathname === '/pesanan' || pathname.startsWith('/pesanan/')) return 'id';
  if (pathname === '/en/orders' || pathname.startsWith('/en/orders/')) return 'en';
  return null;
}

export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const locale = protectedLocale(pathname);
  if (locale && !getSessionCookie(request)) {
    const target = getPathname({
      locale,
      href: { pathname: '/masuk', query: { next: `${pathname}${search}` } },
    });
    return NextResponse.redirect(new URL(target, request.url));
  }
  return handleI18n(request);
}

export const config = {
  matcher: '/((?!api|_next|_vercel|.*\\..*).*)',
};
