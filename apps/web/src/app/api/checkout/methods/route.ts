import { getDuitkuRuntime } from '@/lib/server/duitku.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const rawAmount = Number(new URL(request.url).searchParams.get('amount') ?? '50000');
  const amount = Number.isFinite(rawAmount) && rawAmount >= 1000 ? Math.round(rawAmount) : 50_000;
  const duitku = getDuitkuRuntime();
  const methods = await duitku.getPaymentMethods(amount);
  return Response.json({ methods, simulator: duitku.isSimulator });
}
