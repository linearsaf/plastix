import { type Auth, createAuth, createValkeyStorage } from '@plastix/auth';
import { createDb } from '@plastix/db';
import { authEnv, databaseEnv, googleEnv, loadEnv, mailEnv, valkeyEnv } from '@plastix/env';
import { createMailer } from '@plastix/mail';
import { nextCookies } from 'better-auth/next-js';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getPathname, redirect } from '@/i18n/navigation.ts';
import type { AppPathname } from '@/i18n/routing.ts';
import { type GuardOptions, guardDecision } from './guard.ts';

// One instance per server process (also across dev hot reloads), built on first use so that
// `next build` never needs runtime secrets.
const cache = globalThis as unknown as { plastixAuth?: Auth };

export function getAuth(): Auth {
  if (cache.plastixAuth) return cache.plastixAuth;
  const { DATABASE_URL } = loadEnv(databaseEnv);
  const { BETTER_AUTH_SECRET, BETTER_AUTH_URL } = loadEnv(authEnv);
  const { VALKEY_URL } = loadEnv(valkeyEnv);
  const google = loadEnv(googleEnv);
  const { db } = createDb(DATABASE_URL, { max: 10 });
  cache.plastixAuth = createAuth({
    db,
    mailer: createMailer(loadEnv(mailEnv)),
    secret: BETTER_AUTH_SECRET,
    baseURL: BETTER_AUTH_URL,
    secondaryStorage: createValkeyStorage(VALKEY_URL),
    ...(google.GOOGLE_CLIENT_ID &&
      google.GOOGLE_CLIENT_SECRET && {
        google: { clientId: google.GOOGLE_CLIENT_ID, clientSecret: google.GOOGLE_CLIENT_SECRET },
      }),
    plugins: [nextCookies()],
  });
  return cache.plastixAuth;
}

export function googleEnabled(): boolean {
  return loadEnv(googleEnv).GOOGLE_CLIENT_ID !== undefined;
}

export async function getSession() {
  return getAuth().api.getSession({ headers: await headers() });
}

export type AppSession = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/**
 * Server-side gate for a page at `here`. Visitors go to sign in (and back afterwards), unverified
 * emails go to the verification page, and staff pages are a 404 for everyone else.
 */
export async function requireSession(here: AppPathname, options: GuardOptions = {}): Promise<AppSession> {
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
