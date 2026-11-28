import { getDb, getSession } from '@/lib/auth/server.ts';
import { createAddressSchema, createUserAddress, listUserAddresses } from '@/lib/server/shipping.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const rows = await listUserAddresses(getDb(), session.user.id);
  return Response.json({ addresses: rows });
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
  const parsed = createAddressSchema.safeParse(body);
  if (!parsed.success) return Response.json({ reason: 'invalid_request' }, { status: 400 });

  const row = await createUserAddress(getDb(), session.user.id, parsed.data);
  return Response.json({ address: row }, { status: 201 });
}
