// First owner account (PRD §9: never through public sign-up).
// Run: pnpm --filter @plastix/auth create-owner -- --email saf@plastix.id --name Saf
import { parseArgs } from 'node:util';
import { createDb, type Database, user } from '@plastix/db';
import { authEnv, databaseEnv, loadEnv, mailEnv } from '@plastix/env';
import { createMailer } from '@plastix/mail';
import { eq } from 'drizzle-orm';
import { type Auth, createAuth } from '../create-auth.ts';

/**
 * Creates a verified owner without a password and mails a reset link so they choose one; no password
 * is ever printed. An existing account with that email is promoted instead (idempotent).
 */
export async function createOwner(
  auth: Auth,
  db: Database,
  input: { email: string; name: string },
): Promise<{ userId: string; created: boolean }> {
  const email = input.email.trim().toLowerCase();
  const [existing] = await db.select().from(user).where(eq(user.email, email));
  if (existing) {
    await db.update(user).set({ role: 'owner' }).where(eq(user.id, existing.id));
    return { userId: existing.id, created: false };
  }
  const ctx = await auth.$context;
  const created = await ctx.internalAdapter.createUser(
    { email, name: input.name.trim(), emailVerified: true, role: 'owner' },
    { method: 'admin' },
  );
  await auth.api.requestPasswordReset({ body: { email, redirectTo: '/atur-ulang-sandi' } });
  return { userId: created.id, created: true };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' } } });
  if (!values.email || !values.name) {
    console.error('usage: create-owner --email <address> --name <name>');
    process.exit(2);
  }
  const { DATABASE_URL } = loadEnv(databaseEnv);
  const { BETTER_AUTH_SECRET, BETTER_AUTH_URL } = loadEnv(authEnv);
  const { db, close } = createDb(DATABASE_URL, { max: 1 });
  const mailer = createMailer(loadEnv(mailEnv));
  const auth = createAuth({ db, mailer, secret: BETTER_AUTH_SECRET, baseURL: BETTER_AUTH_URL });
  const result = await createOwner(auth, db, { email: values.email, name: values.name });
  console.log(
    result.created
      ? `owner created: ${values.email}. A password reset link was emailed.`
      : `existing account ${values.email} is now owner.`,
  );
  // Mail is sent in the background; give it a moment before closing the pool.
  await new Promise((r) => setTimeout(r, 1500));
  await close();
}
