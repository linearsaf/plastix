import { getDb, getSession } from '@/lib/auth/server.ts';
import { buildCustomerInvoicePdf } from '@/lib/server/orders.ts';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ orderNumber: string }> }) {
  const session = await getSession();
  if (!session) return Response.json({ reason: 'unauthenticated' }, { status: 401 });
  const { orderNumber } = await context.params;
  const pdfBytes = await buildCustomerInvoicePdf(getDb(), session.user.id, orderNumber);
  if (!pdfBytes) return Response.json({ reason: 'not_found' }, { status: 404 });

  return new Response(new Uint8Array(pdfBytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="invoice-${orderNumber}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
