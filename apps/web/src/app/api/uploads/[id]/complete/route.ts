import { getDb, getSession } from '@/lib/auth/server.ts';
import { getStorage } from '@/lib/server/storage.ts';
import { completeUpload } from '@/lib/server/uploads.ts';

export const dynamic = 'force-dynamic';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, getSession()]);
  return completeUpload({ db: getDb(), storage: getStorage().driver, session }, id);
}
