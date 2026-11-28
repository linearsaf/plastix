import { type Auth, createAuthFromEnv } from '@plastix/auth';
import type { Database } from '@plastix/db';
import { nextCookies } from 'better-auth/next-js';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getPathname, redirect } from '@/i18n/navigation.ts';
import type { StaticPathname } from '@/i18n/routing.ts';
import { type GuardOptions, guardDecision } from './guard.ts';

// One instance per server process (also across dev hot reloads), built on first use so that
// `next build` never needs runtime secrets. Same factory as the CLI scripts (shared tokens).
const cache = globalThis as unknown as { plastixAuth?: { auth: Auth; db: Database; googleEnabled: boolean } };

function instance() {
  cache.plastixAuth ??= createAuthFromEnv(process.env, { plugins: [nextCookies()] });
  return cache.plastixAuth;
}

export const getAuth = (): Auth => instance().auth;
export const googleEnabled = (): boolean => instance().googleEnabled;
/** The app's database, sharing the auth instance's pool. */
export const getDb = (): Database => instance().db;

export async function getSession() {
  // headers() first: it marks the page dynamic before any env is read, so `next build` never
  // tries to prerender a session-dependent page (and never needs runtime secrets).
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
}

export type AppSession = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/**
 * Server-side gate for a page at `here`. Visitors go to sign in (and back afterwards), unverified
 * emails go to the verification page, and staff pages are a 404 for everyone else.
 */
export async function requireSession(here: StaticPathname, options: GuardOptions = {}): Promise<AppSession> {
  const session = await getSession();
  const decision = guardDecision(session, options);
  if (decision === 'ok' && session) return session;
  if (decision === 'not-found') notFound();
  const locale = await getLocale();
  const next = getPathname({ locale, href: here });
  return redirect({
    href: { pathname: decision === 'verify' ? '/verifikasi-email' : '/masuk', query: { next } },
    locale,
  });
}
