import { transition } from '@taktils/core';
import { auditLogs, type Database, orders, shipments, user as userTable } from '@taktils/db';
import { type Mailer, orderCompletedEmail } from '@taktils/mail';
import { and, eq, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Tracker } from './tracker.ts';

const trackJobSchema = z.object({ orderId: z.uuid().optional() }).strict();

/**
 * Validates `track-shipments` job data. Scheduler jobs carry `{}` (full poll); the web adds
 * `{ orderId }`. Anything else returns null so a bad payload never falls back to a full poll.
 */
export function parseTrackShipmentsJob(data: unknown): { orderId?: string | undefined } | null {
  const parsed = trackJobSchema.safeParse(data ?? {});
  return parsed.success ? parsed.data : null;
}

export interface TrackShipmentsResult {
  checked: number;
  changed: number;
  completedOrderNumbers: string[];
  errors: number;
}

/**
 * Polls the courier for every shipped order with a waybill, stores the event history and
 * completes orders the courier reports as delivered. One failing waybill never stops the run.
 */
export async function trackShipments(
  db: Database,
  deps: { tracker: Tracker; mailer?: Mailer | null | undefined; appUrl: string; now?: Date },
  options: { orderId?: string | undefined } = {},
): Promise<TrackShipmentsResult> {
  const now = deps.now ?? new Date();
  const rows = await db
    .select({
      shipmentId: shipments.id,
      awb: shipments.awbNumber,
      trackingStatus: shipments.trackingStatus,
      history: shipments.trackingHistoryJson,
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      customerEmail: userTable.email,
      customerName: userTable.name,
      anonymizedAt: userTable.anonymizedAt,
    })
    .from(shipments)
    .innerJoin(orders, eq(orders.id, shipments.orderId))
    .innerJoin(userTable, eq(userTable.id, orders.userId))
    .where(
      and(
        eq(orders.status, 'shipped'),
        isNotNull(shipments.awbNumber),
        ...(options.orderId !== undefined ? [eq(orders.id, options.orderId)] : []),
      ),
    );

  const result: TrackShipmentsResult = { checked: 0, changed: 0, completedOrderNumbers: [], errors: 0 };
  const appUrl = deps.appUrl.replace(/\/$/, '');

  for (const row of rows) {
    if (!row.awb) continue;
    result.checked += 1;

    let tracking: Awaited<ReturnType<Tracker>>;
    try {
      tracking = await deps.tracker(row.awb);
    } catch (err) {
      result.errors += 1;
      console.warn(
        `[worker] tracking failed for ${row.orderNumber}:`,
        err instanceof Error ? err.message : err,
      );
      await db.update(shipments).set({ trackingCheckedAt: now }).where(eq(shipments.id, row.shipmentId));
      continue;
    }

    const changed = tracking.status !== row.trackingStatus || tracking.events.length !== row.history.length;
    if (changed) result.changed += 1;

    const completed = await db.transaction(async (tx) => {
      await tx
        .update(shipments)
        .set({
          trackingCheckedAt: now,
          ...(changed
            ? {
                trackingHistoryJson: tracking.events,
                trackingStatus: tracking.status,
                trackingChangedAt: now,
              }
            : {}),
        })
        .where(eq(shipments.id, row.shipmentId));

      if (!tracking.delivered) return false;

      const { status: nextStatus } = transition('shipped', 'complete');
      const [updated] = await tx
        .update(orders)
        .set({ status: nextStatus, updatedAt: now, closedAt: now })
        .where(and(eq(orders.id, row.orderId), eq(orders.status, 'shipped')))
        .returning({ id: orders.id });
      if (!updated) return false;

      await tx
        .update(shipments)
        .set({ status: 'DELIVERED', deliveredAt: tracking.deliveredAt ?? now })
        .where(eq(shipments.id, row.shipmentId));
      await tx.insert(auditLogs).values({
        actorId: null,
        action: 'order.auto_completed',
        entityType: 'order',
        entityId: row.orderNumber,
        payloadJson: { awb: row.awb, from: 'shipped', to: nextStatus },
      });
      return true;
    });

    if (!completed) continue;
    result.completedOrderNumbers.push(row.orderNumber);

    if (deps.mailer && !row.anonymizedAt) {
      try {
        await deps.mailer.send(
          orderCompletedEmail({
            to: row.customerEmail,
            locale: 'id',
            customerName: row.customerName,
            orderNumber: row.orderNumber,
            orderUrl: `${appUrl}/pesanan/${row.orderNumber}`,
          }),
        );
      } catch (err) {
        console.warn(
          `[worker] completed email failed for ${row.orderNumber}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  return result;
}
