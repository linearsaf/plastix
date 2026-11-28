import { getDb, getSession } from '@/lib/auth/server.ts';
import {
  addCartItemSchema,
  addLibraryItemToCart,
  addUploadCartItemSchema,
  addUploadItemToCart,
  CartInputError,
  CartNotFoundError,
  getCartSnapshot,
} from '@/lib/server/cart.ts';
import { latestPricingConfig } from '@/lib/server/price.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  const db = getDb();
  if (!session) {
    const config = await latestPricingConfig(db);
    return Response.json({
      items: [],
      itemCount: 0,
      subtotalIdr: 0,
      provisional: !config.isConfigured,
      checkoutBlockedReasons: ['empty'],
    });
  }
  return Response.json(await getCartSnapshot(db, session.user.id));
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ reason: 'invalid_request' }, { status: 400 });
  }

  const isUpload =
    typeof body === 'object' && body !== null && (body as { itemType?: unknown }).itemType === 'UPLOAD_PRINT';

  try {
    if (isUpload) {
      const parsed = addUploadCartItemSchema.safeParse(body);
      if (!parsed.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
      const snapshot = await addUploadItemToCart(getDb(), { user: session.user }, parsed.data);
      return Response.json(snapshot, { status: 201 });
    }

    const parsed = addCartItemSchema.safeParse(body);
    if (!parsed.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });
    const snapshot = await addLibraryItemToCart(getDb(), session.user.id, parsed.data);
    return Response.json(snapshot, { status: 201 });
  } catch (error) {
    if (error instanceof CartNotFoundError) return Response.json({ reason: 'not_found' }, { status: 404 });
    if (error instanceof CartInputError)
      return Response.json({ reason: 'invalid_request', message: error.message }, { status: 400 });
    throw error;
  }
}
