import { z } from 'zod';
import { getDb, getSession } from '@/lib/auth/server.ts';
import { CartInputError, CartNotFoundError, requestReReview } from '@/lib/server/cart.ts';

export const dynamic = 'force-dynamic';

interface Params {
  params: Promise<{ id: string }>;
}

/** "Minta review ulang": sends an expired approved review line back to the reviewers. */
export async function POST(_request: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ reason: 'not_found' }, { status: 404 });
  try {
    return Response.json(await requestReReview(getDb(), session.user.id, id));
  } catch (error) {
    if (error instanceof CartNotFoundError) return Response.json({ reason: 'not_found' }, { status: 404 });
    if (error instanceof CartInputError) return Response.json({ reason: error.message }, { status: 409 });
    throw error;
  }
}
