import {
  auditLogs,
  cartItems,
  type Database,
  modelFiles,
  orderItems,
  orders,
  productionJobs,
  sliceResults,
} from '@plastix/db';
import type { StorageDriver } from '@plastix/storage';
import { and, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { stillReferenced } from './retention.ts';

export interface GcodeRetentionResult {
  /** Slice rows whose G-code was released in this run. */
  slices: number;
  /** Storage objects deleted. */
  objects: number;
  /** Keys that could not be deleted; the row is already marked purged. */
  errors: string[];
}

/** One run stops after this many batches, like `purgeExpiredUploads`. */
const MAX_BATCHES = 50;
const DEFAULT_GRACE_DAYS = 30;
const DAY_MS = 86_400_000;

/**
 * PRD §10 / UU PDP, M10-Q2: the G-code sliced from a customer's upload is deleted once nothing
 * needs it: the slice is older than `graceDays`, no cart line points at it, and no order that is
 * still open (checkout until delivery) or closed less than `graceDays` ago uses it. The row stays
 * (weights and times feed calibration and pricing), marked `gcode_purged_at`; its keys are emptied.
 * Catalog G-code is curated and never touched.
 *
 * G-code keys come from the slice cache key (sha256 of the bytes), so two uploads of the same file
 * share one object: it is deleted only once no live row points at it (`stillReferenced`).
 */
export async function purgeOrderGcode(
  db: Database,
  storage: StorageDriver,
  options: { now?: Date; graceDays?: number; batchSize?: number } = {},
): Promise<GcodeRetentionResult> {
  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - (options.graceDays ?? DEFAULT_GRACE_DAYS) * DAY_MS);
  const batchSize = options.batchSize ?? 200;
  const result: GcodeRetentionResult = { slices: 0, objects: 0, errors: [] };

  // An order holds its G-code until it has been closed for the whole grace period. Dates are bound
  // through column operators (`gt`), never raw in sql``: only the column encoder sends UTC wall time
  // to a `timestamp` column; a raw Date goes out in the worker's local time.
  const orderHolds = or(isNull(orders.closedAt), gt(orders.closedAt, cutoff));
  const eligible = and(
    isNull(sliceResults.gcodePurgedAt),
    sql`((${sliceResults.outputStorageKey} is not null and ${sliceResults.outputStorageKey} <> '')
      or jsonb_array_length(${sliceResults.partsJson}) > 0)`,
    lte(sliceResults.createdAt, cutoff),
    sql`exists (
      select 1 from ${modelFiles}
      where ${modelFiles.id} = ${sliceResults.modelFileId} and ${modelFiles.sourceType} = 'UPLOAD'
    )`,
    sql`not exists (select 1 from ${cartItems} where ${cartItems.sliceResultId} = ${sliceResults.id})`,
    sql`not exists (
      select 1 from ${orderItems}
      join ${orders} on ${orders.id} = ${orderItems.orderId}
      where ${orderItems.sliceResultId} = ${sliceResults.id} and ${orderHolds}
    )`,
    // A production job may be re-linked to a newer slice than its order line (re-slice).
    sql`not exists (
      select 1 from ${productionJobs}
      join ${orderItems} on ${orderItems.id} = ${productionJobs.orderItemId}
      join ${orders} on ${orders.id} = ${orderItems.orderId}
      where ${productionJobs.sliceResultId} = ${sliceResults.id} and ${orderHolds}
    )`,
  );

  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const rows = await db
      .select({
        id: sliceResults.id,
        outputStorageKey: sliceResults.outputStorageKey,
        partsJson: sliceResults.partsJson,
      })
      .from(sliceResults)
      .where(eligible)
      .limit(batchSize);
    if (rows.length === 0) break;

    for (const row of rows) {
      const candidates = new Set<string>();
      const purged = await db.transaction(async (tx) => {
        // Re-checked in the update so a cart line or order added since the select keeps the row.
        const [updated] = await tx
          .update(sliceResults)
          .set({
            outputStorageKey: null,
            partsJson: row.partsJson.map((p) => ({ ...p, outputStorageKey: '' })),
            gcodePurgedAt: now,
          })
          .where(and(eq(sliceResults.id, row.id), eligible))
          .returning({ id: sliceResults.id });
        if (!updated) return false;
        if (row.outputStorageKey) candidates.add(row.outputStorageKey);
        for (const p of row.partsJson) if (p.outputStorageKey) candidates.add(p.outputStorageKey);
        // Always null today (M9-Q2), but a job must not keep pointing at deleted G-code.
        // `returning` yields the new (null) value, so read the keys first.
        const jobs = await tx
          .select({ id: productionJobs.id, key: productionJobs.gcodeStorageKey })
          .from(productionJobs)
          .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
          .where(and(eq(orderItems.sliceResultId, row.id), isNotNull(productionJobs.gcodeStorageKey)));
        if (jobs.length > 0) {
          await tx
            .update(productionJobs)
            .set({ gcodeStorageKey: null })
            .where(
              inArray(
                productionJobs.id,
                jobs.map((j) => j.id),
              ),
            );
        }
        for (const j of jobs) if (j.key) candidates.add(j.key);
        return true;
      });
      if (!purged) continue;
      result.slices += 1;

      for (const key of candidates) {
        if (await stillReferenced(db, key)) continue;
        try {
          await storage.deleteObject(key);
          result.objects += 1;
        } catch (err) {
          result.errors.push(key);
          console.warn(`[retention] could not delete ${key}:`, err instanceof Error ? err.message : err);
        }
      }
    }
  }

  await db.insert(auditLogs).values({
    actorId: null,
    action: 'retention.gcode',
    entityType: 'retention',
    entityId: now.toISOString().slice(0, 10),
    // Counts only: keys derive from the customer's file.
    payloadJson: { ...result, errors: result.errors.length },
  });
  return result;
}
