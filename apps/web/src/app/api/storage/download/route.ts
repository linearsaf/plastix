import { getStorage } from '@/lib/server/storage.ts';
import { serveFsDownload } from '@/lib/server/uploads.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { driver, fsSecret } = getStorage();
  if (fsSecret === null) return new Response(null, { status: 404 });
  return serveFsDownload(request, { storage: driver, hmacSecret: fsSecret });
}
