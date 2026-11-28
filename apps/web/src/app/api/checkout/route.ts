import { getDb, getSession } from '@/lib/auth/server.ts';
import { checkoutSchema, createCheckoutOrder, OrderError } from '@/lib/server/orders.ts';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ reason: 'invalid_request' }, { status: 400 });
  }
  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ reason: 'invalid_request' }, { status: 400 });
  }

  try {
    const order = await createCheckoutOrder(
      getDb(),
      {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        emailVerified: session.user.emailVerified,
      },
      parsed.data,
    );
    return Response.json({ order }, { status: 201 });
  } catch (err) {
    if (err instanceof OrderError) {
      return Response.json({ reason: err.code, message: err.message }, { status: err.status });
    }
    throw err;
  }
}
