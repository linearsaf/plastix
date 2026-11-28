import { createDb } from '@plastix/db';
import { authEnv, databaseEnv, googleEnv, loadEnv, mailEnv, valkeyEnv } from '@plastix/env';
import { createMailer, type Mailer } from '@plastix/mail';
import type { BetterAuthPlugin } from 'better-auth';
import { createAuth } from './create-auth.ts';
import { createValkeyStorage } from './valkey-storage.ts';

/**
 * The one way to build Better Auth for a process (web server, CLI scripts). Every instance gets the
 * same database, Valkey storage and secrets, so a token one process issues (a reset link from the
 * create-owner script) is accepted by another (the web server).
 */
export function createAuthFromEnv(
  source: Record<string, string | undefined> = process.env,
  options: { mailer?: Mailer; plugins?: BetterAuthPlugin[]; poolSize?: number } = {},
) {
  const { DATABASE_URL } = loadEnv(databaseEnv, source);
  const { BETTER_AUTH_SECRET, BETTER_AUTH_URL } = loadEnv(authEnv, source);
  const { VALKEY_URL } = loadEnv(valkeyEnv, source);
  const google = loadEnv(googleEnv, source);
  const { db, close: closeDb } = createDb(DATABASE_URL, { max: options.poolSize ?? 10 });
  const storage = createValkeyStorage(VALKEY_URL);
  const auth = createAuth({
    db,
    mailer: options.mailer ?? createMailer(loadEnv(mailEnv, source)),
    secret: BETTER_AUTH_SECRET,
    baseURL: BETTER_AUTH_URL,
    secondaryStorage: storage,
    ...(google.GOOGLE_CLIENT_ID &&
      google.GOOGLE_CLIENT_SECRET && {
        google: { clientId: google.GOOGLE_CLIENT_ID, clientSecret: google.GOOGLE_CLIENT_SECRET },
      }),
    ...(options.plugins && { plugins: options.plugins }),
  });
  return {
    auth,
    db,
    googleEnabled: google.GOOGLE_CLIENT_ID !== undefined,
    async close() {
      await storage.close();
      await closeDb();
    },
  };
}
