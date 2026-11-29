import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { reviewModelFile } from '@/lib/server/admin/admin-reviews.ts';
import { isUuid } from '@/lib/server/admin/http.ts';
import { getStorage } from '@/lib/server/storage.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

/** Staff-only download of the customer's original file, via a 5-minute signed URL. */
export async function GET(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ review: ['read'] });
  if (!gate.ok) return gate.response;
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ reason: 'not_found' }, { status: 404 });
  const file = await reviewModelFile(getDb(), id);
  if (!file) return Response.json({ reason: 'not_found' }, { status: 404 });
  const url = await getStorage().driver.getDownloadUrl({
    key: file.key,
    expiresSeconds: 300,
    downloadFilename: file.filename,
  });
  return Response.redirect(new URL(url, request.url), 302);
}
