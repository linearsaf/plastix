import { transition } from '@taktils/core';
import { auditLogs, type Database, orders, payments, user as userTable } from '@taktils/db';
import { type Mailer, orderExpiredEmail } from '@taktils/mail';
import { and, eq, lte } from 'drizzle-orm';

export interface ExpireOrdersResult {
  expiredOrderNumbers: string[];
  emailed: number;
}

/**
 * Cancels `awaiting_payment` orders whose 24-hour payment deadline has elapsed,
 * marks pending payment records `EXPIRED`, logs an audit entry and emails customers.
 */
export async function expireUnpaidOrders(
  db: Database,
  options: { appUrl: string; mailer?: Mailer | null | undefined; now?: Date },
): Promise<ExpireOrdersResult> {
  const now = options.now ?? new Date();
  const candidates = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      userId: orders.userId,
      totalIdr: orders.totalIdr,
      paymentExpiresAt: orders.paymentExpiresAt,
      customerEmail: userTable.email,
      customerName: userTable.name,
    })
    .from(orders)
    .innerJoin(userTable, eq(userTable.id, orders.userId))
    .where(and(eq(orders.status, 'awaiting_payment'), lte(orders.paymentExpiresAt, now)));

  if (candidates.length === 0) {
    return { expiredOrderNumbers: [], emailed: 0 };
  }

  const { status: nextStatus } = transition('awaiting_payment', 'expire');
  const expiredOrderNumbers: string[] = [];
  let emailed = 0;
  const libraryUrl = `${options.appUrl.replace(/\/$/, '')}/library`;

  for (const row of candidates) {
    const transitioned = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(orders)
        .set({ status: nextStatus, updatedAt: now, closedAt: now })
        .where(and(eq(orders.id, row.id), eq(orders.status, 'awaiting_payment')))
        .returning({ id: orders.id });

      if (!updated) return false;

      await tx
        .update(payments)
        .set({ status: 'EXPIRED' })
        .where(and(eq(payments.orderId, row.id), eq(payments.status, 'PENDING')));

      await tx.insert(auditLogs).values({
        actorId: null,
        action: 'order.expired',
        entityType: 'order',
        entityId: row.id,
        payloadJson: {
          orderNumber: row.orderNumber,
          previousStatus: 'awaiting_payment',
          nextStatus,
          paymentExpiresAt: row.paymentExpiresAt.toISOString(),
        },
      });

      return true;
    });

    if (!transitioned) continue;
    expiredOrderNumbers.push(row.orderNumber);

    if (options.mailer) {
      try {
        await options.mailer.send(
          orderExpiredEmail({
            to: row.customerEmail,
            locale: 'id',
            customerName: row.customerName,
            orderNumber: row.orderNumber,
            totalIdr: row.totalIdr,
            libraryUrl,
          }),
        );
        emailed += 1;
      } catch (err) {
        console.warn(
          `[worker] expired email failed for ${row.orderNumber}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  return { expiredOrderNumbers, emailed };
}
