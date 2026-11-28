import { getStorage } from '@/lib/server/storage.ts';
import { receiveFsUpload } from '@/lib/server/uploads.ts';

export const dynamic = 'force-dynamic';

export async function PUT(request: Request) {
  const { driver, fsSecret } = getStorage();
  if (fsSecret === null) return new Response(null, { status: 404 });
  return receiveFsUpload(request, { storage: driver, hmacSecret: fsSecret });
}
