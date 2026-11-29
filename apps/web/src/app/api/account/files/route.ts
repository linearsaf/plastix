import { getDb } from '@/lib/auth/server.ts';
import { deleteMyFiles } from '@/lib/server/account-data.ts';
import { accountDeps, accountError, accountSession } from '@/lib/server/account-http.ts';

export const dynamic = 'force-dynamic';

/** "Hapus semua file model saya" from /akun. */
export async function POST() {
  const session = await accountSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  try {
    return Response.json(await deleteMyFiles(getDb(), session.user.id, accountDeps()));
  } catch (error) {
    return accountError(error);
  }
}
