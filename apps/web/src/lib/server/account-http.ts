import { getAuth, getSession } from '@/lib/auth/server.ts';
import { type AccountDataDeps, AccountDataError } from '@/lib/server/account-data.ts';
import { getMailer } from '@/lib/server/mail.ts';
import { triggerRetentionNow } from '@/lib/server/queue.ts';

/** A signed-in, real account: anonymous visitors have nothing to delete here. */
export async function accountSession() {
  const session = await getSession();
  if (!session || session.user.isAnonymous) return null;
  return session;
}

export const accountDeps = (locale: 'id' | 'en' = 'id'): AccountDataDeps => ({
  mailer: getMailer(),
  appUrl: process.env.APP_URL ?? 'http://localhost:3000',
  locale,
  onFilesMarked: triggerRetentionNow,
  // Context7 (Better Auth): internalAdapter.deleteUserSessions clears the database rows and the
  // secondary-storage cache, which `delete from session` alone does not.
  revokeSessions: async (userId) => {
    const ctx = await getAuth().$context;
    await ctx.internalAdapter.deleteUserSessions(userId);
  },
});

export function accountError(error: unknown): Response {
  if (error instanceof AccountDataError)
    return Response.json({ reason: error.code }, { status: error.status });
  throw error;
}
