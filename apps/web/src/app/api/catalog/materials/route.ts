import { getDb } from '@/lib/auth/server.ts';
import { catalogMaterialsResponse } from '@/lib/server/catalog.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  return catalogMaterialsResponse(getDb());
}
