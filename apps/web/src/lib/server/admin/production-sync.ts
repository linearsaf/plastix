import { type Grams, type OrderStatus, progressEvents, reservationsFor, transition } from '@taktils/core';
import {
  filaments,
  modelFiles,
  orderItems,
  orders,
  printers,
  productionJobs,
  sliceResults,
} from '@taktils/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { audit, type DbOrTx } from './audit.ts';

const slotIdsOf = (snapshot: unknown): string[] => {
  const ids = (snapshot as { slotFilamentIds?: unknown } | null)?.slotFilamentIds;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
};

async function changeReserved(tx: DbOrTx, grams: Grams, sign: 1 | -1): Promise<void> {
  for (const [filamentId, g] of Object.entries(grams)) {
    if (g <= 0) continue;
    await tx
      .update(filaments)
      .set({ reservedGrams: sql`greatest(0, ${filaments.reservedGrams} + ${sign * g})` })
      .where(eq(filaments.id, filamentId));
  }
}

/**
 * Turns a paid order into QUEUED production jobs (one per physical line), holding back filament
 * per AMS slot (M9-Q3) and taking the order's upload files out of the 30-day retention (Q24/Q30).
 * Returns how many jobs were created; zero when no printer is active.
 */
export async function createProductionJobsForOrder(
  tx: DbOrTx,
  orderId: string,
  dueAt: Date,
): Promise<number> {
  // Maintenance pauses printing, not queueing: a paid order still needs its jobs, or it would sit
  // in "Dibayar" forever. Prefer an active printer, then one in maintenance, then any.
  const [printer] = await tx
    .select({ id: printers.id })
    .from(printers)
    .orderBy(
      sql`case ${printers.status} when 'ACTIVE' then 0 when 'MAINTENANCE' then 1 else 2 end`,
      printers.createdAt,
    )
    .limit(1);
  const items = await tx
    .select({ item: orderItems, slotWeights: sliceResults.slotWeightsJson })
    .from(orderItems)
    .leftJoin(sliceResults, eq(sliceResults.id, orderItems.sliceResultId))
    .where(eq(orderItems.orderId, orderId));

  const fileIds = items.map((r) => r.item.modelFileId).filter((id): id is string => id !== null);
  if (fileIds.length > 0) {
    await tx
      .update(modelFiles)
      .set({ expiresAt: null })
      .where(and(inArray(modelFiles.id, fileIds), eq(modelFiles.sourceType, 'UPLOAD')));
  }
  if (!printer) return 0;

  let created = 0;
  for (const { item, slotWeights } of items) {
    if (item.itemType === 'DIGITAL') continue;
    const grams = reservationsFor({
      filamentId: item.filamentId,
      slotFilamentIds: slotIdsOf(item.pricingSnapshotJson),
      slotWeightsGrams: slotWeights ?? [],
      quantity: item.quantity,
      lineWeightG: item.estimatedWeightG,
    });
    await tx.insert(productionJobs).values({
      orderItemId: item.id,
      printerId: printer.id,
      nozzleDiameterMm: item.nozzleDiameterMm ?? 0.4,
      filamentId: item.filamentId,
      sliceResultId: item.sliceResultId,
      status: 'QUEUED',
      attemptNumber: 1,
      priorityDueAt: dueAt,
      reservedGramsJson: grams,
    });
    await changeReserved(tx, grams, 1);
    created += 1;
  }
  return created;
}

/** Gives a job's held filament back and deducts what it actually used from stock. */
export async function releaseJobReservation(tx: DbOrTx, jobId: string, consumed: Grams = {}): Promise<void> {
  const [job] = await tx
    .select({ reserved: productionJobs.reservedGramsJson })
    .from(productionJobs)
    .where(eq(productionJobs.id, jobId))
    .for('update');
  if (!job) return;
  await changeReserved(tx, job.reserved, -1);
  for (const [filamentId, g] of Object.entries(consumed)) {
    if (g <= 0) continue;
    await tx
      .update(filaments)
      .set({ stockGrams: sql`greatest(0, ${filaments.stockGrams} - ${g})` })
      .where(eq(filaments.id, filamentId));
  }
  await tx.update(productionJobs).set({ reservedGramsJson: {} }).where(eq(productionJobs.id, jobId));
}

/**
 * Brings the order status in line with its jobs (Antre → Dicetak → QC, or back to Antre after a
 * failed print). Locks the order row so two operators cannot race. Returns the resulting status.
 */
export async function syncOrderProgress(
  tx: DbOrTx,
  orderId: string,
  actorId: string | null,
): Promise<OrderStatus> {
  const [order] = await tx
    .select({ status: orders.status, orderNumber: orders.orderNumber })
    .from(orders)
    .where(eq(orders.id, orderId))
    .for('update');
  if (!order) throw new Error(`order ${orderId} not found`);
  const jobs = await tx
    .select({
      orderItemId: productionJobs.orderItemId,
      attemptNumber: productionJobs.attemptNumber,
      status: productionJobs.status,
    })
    .from(productionJobs)
    .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
    .where(eq(orderItems.orderId, orderId));

  const events = progressEvents(order.status, jobs);
  if (events.length === 0) return order.status;
  const to = events.reduce<OrderStatus>((s, e) => transition(s, e).status, order.status);
  await tx.update(orders).set({ status: to }).where(eq(orders.id, orderId));
  await audit(tx, {
    actorId,
    action: 'order.status',
    entityType: 'order',
    entityId: order.orderNumber,
    payload: { from: order.status, to, events },
  });
  return to;
}
