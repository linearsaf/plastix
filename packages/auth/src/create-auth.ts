import { account, type Database, session, user, verification } from '@taktils/db';
import type { Mailer } from '@taktils/mail';
import { type BetterAuthPlugin, betterAuth, type SecondaryStorage } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin, anonymous } from 'better-auth/plugins';
import { type AuthEmailKind, authEmail, localeFromUrl } from './emails.ts';
import { mergeAnonymousData } from './merge-anonymous.ts';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './policy.ts';
import { ac, roles } from './roles.ts';

export interface CreateAuthOptions {
  db: Database;
  mailer: Mailer;
  secret: string;
  /** Public origin, e.g. https://taktils.com; auth lives under /api/auth. */
  baseURL: string;
  /** Valkey-backed store for rate limits; without it limits stay in memory. */
  secondaryStorage?: SecondaryStorage;
  google?: { clientId: string; clientSecret: string };
  rateLimit?: { enabled?: boolean };
  /** Framework plugins added by the app (e.g. nextCookies in apps/web). */
  plugins?: BetterAuthPlugin[];
}

export { MIN_PASSWORD_LENGTH } from './policy.ts';

export function createAuth(options: CreateAuthOptions) {
  const { db, mailer } = options;
  // Sending is not awaited so response time does not reveal whether an account exists.
  const mail = (kind: AuthEmailKind, to: string, name: string, url: string) => {
    void mailer.send({ to, ...authEmail(kind, localeFromUrl(url), url, name) }).catch((err: unknown) => {
      console.error(`[auth] ${kind} email to ${to} failed`, err);
    });
  };

  return betterAuth({
    secret: options.secret,
    baseURL: options.baseURL,
    basePath: '/api/auth',
    database: drizzleAdapter(db, { provider: 'pg', schema: { user, session, account, verification } }),
    ...(options.secondaryStorage && { secondaryStorage: options.secondaryStorage }),
    session: { storeSessionInDatabase: true },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      sendResetPassword: async ({ user: u, url }) => mail('reset', u.email, u.name, url),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 3600,
      sendVerificationEmail: async ({ user: u, url }) => mail('verify', u.email, u.name, url),
    },
    ...(options.google && {
      socialProviders: {
        google: { clientId: options.google.clientId, clientSecret: options.google.clientSecret },
      },
    }),
    // Google proves the address; an unverified local account is never linked to it.
    account: { accountLinking: { enabled: true } },
    rateLimit: {
      ...(options.rateLimit?.enabled !== undefined && { enabled: options.rateLimit.enabled }),
      storage: options.secondaryStorage ? 'secondary-storage' : 'memory',
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 60, max: 5 },
        '/request-password-reset': { window: 300, max: 3 },
        '/send-verification-email': { window: 300, max: 3 },
      },
    },
    plugins: [
      anonymous({
        emailDomainName: 'anon.taktils.com',
        onLinkAccount: async ({ anonymousUser, newUser }) =>
          mergeAnonymousData(db, anonymousUser.user.id, newUser.user.id),
      }),
      admin({ ac, roles, defaultRole: 'customer', adminRoles: ['owner'] }),
      ...(options.plugins ?? []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
