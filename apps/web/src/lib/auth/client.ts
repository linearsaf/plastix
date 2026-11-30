import { ac, roles } from '@taktils/auth/roles';
import { adminClient, anonymousClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

/** Browser side of Better Auth; same origin, `/api/auth`. */
export const authClient = createAuthClient({
  plugins: [anonymousClient(), adminClient({ ac, roles })],
});

/** Upload, quote and cart work anonymously (PRD §8): create the anonymous session only when needed. */
export async function ensureAnonymousSession(): Promise<void> {
  const { data } = await authClient.getSession();
  if (!data) await authClient.signIn.anonymous();
}
