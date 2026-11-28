import { z } from 'zod';
import { getDb, getSession } from '@/lib/auth/server.ts';
import {
  CartInputError,
  CartNotFoundError,
  deleteCartItem,
  updateCartItem,
  updateCartItemSchema,
} from '@/lib/server/cart.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ reason: 'not_found' }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ reason: 'invalid_request' }, { status: 400 });
  }
  const parsed = updateCartItemSchema.safeParse(body);
  if (!parsed.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });

  try {
    return Response.json(await updateCartItem(getDb(), session.user.id, id, parsed.data.quantity));
  } catch (error) {
    if (error instanceof CartNotFoundError) return Response.json({ reason: 'not_found' }, { status: 404 });
    if (error instanceof CartInputError) return Response.json({ reason: 'invalid_request' }, { status: 400 });
    throw error;
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ reason: 'not_found' }, { status: 404 });

  try {
    return Response.json(await deleteCartItem(getDb(), session.user.id, id));
  } catch (error) {
    if (error instanceof CartNotFoundError) return Response.json({ reason: 'not_found' }, { status: 404 });
    throw error;
  }
}
