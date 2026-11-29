import { getDb } from '@/lib/auth/server.ts';
import { requireStaffApi } from '@/lib/auth/staff-api.ts';
import { productionFile } from '@/lib/server/admin/admin-production.ts';
import { isUuid } from '@/lib/server/admin/http.ts';
import { getStorage } from '@/lib/server/storage.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ jobId: string; kind: string }>;
}

/**
 * Staff-only download of a job's `.gcode.3mf` plate or the customer's original model, for
 * Bambu Studio on the PC. Redirects to a short-lived signed URL; storage keys never reach the page.
 */
export async function GET(request: Request, { params }: Params) {
  const gate = await requireStaffApi({ production: ['read'] });
  if (!gate.ok) return gate.response;
  const { jobId, kind } = await params;
  if (!isUuid(jobId) || (kind !== 'gcode' && kind !== 'model')) {
    return Response.json({ reason: 'not_found' }, { status: 404 });
  }
  const part = Number(new URL(request.url).searchParams.get('part') ?? '0');
  if (!Number.isInteger(part) || part < 0 || part > 63) {
    return Response.json({ reason: 'not_found' }, { status: 404 });
  }
  const file = await productionFile(getDb(), jobId, kind, part);
  if (!file) return Response.json({ reason: 'not_found' }, { status: 404 });
  const url = await getStorage().driver.getDownloadUrl({
    key: file.key,
    expiresSeconds: 300,
    downloadFilename: file.filename,
  });
  return Response.redirect(new URL(url, request.url), 302);
}
