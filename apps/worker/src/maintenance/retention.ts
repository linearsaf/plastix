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
import { and, eq, isNull, lte, ne, sql } from 'drizzle-orm';

export interface RetentionResult {
  files: number;
  objects: number;
  sliceResults: number;
  cartItems: number;
  /** Keys that could not be deleted; they are retried by the next run only if still unreferenced. */
  errors: string[];
}

/** One run stops after this many batches so a backlog cannot hold the maintenance queue forever. */
const MAX_BATCHES = 50;

/**
 * PRD §10 / UU PDP: uploads never ordered are deleted 30 days after upload (`model_files.expires_at`,
 * set at upload, cleared when an order is paid, set again when the customer deletes their data). A
 * file an open order (checkout until delivery) still points at is kept; finished and cancelled
 * orders do not hold it. Rows are soft-deleted (`deleted_at`) so orders and audit
 * history keep their references; the stored bytes are what goes.
 *
 * Previews and G-code are content-addressed (sha256 / slice cache key), so another live file with
 * the same content may share them: those objects are deleted only once nothing live points at them.
 */
export async function purgeExpiredUploads(
  db: Database,
  storage: StorageDriver,
  options: { now?: Date; batchSize?: number } = {},
): Promise<RetentionResult> {
  const now = options.now ?? new Date();
  const batchSize = options.batchSize ?? 200;
  const result: RetentionResult = { files: 0, objects: 0, sliceResults: 0, cartItems: 0, errors: [] };

  const openOrderUses = sql`exists (
    select 1 from ${orderItems}
    join ${orders} on ${orders.id} = ${orderItems.orderId}
    where ${orderItems.modelFileId} = ${modelFiles.id}
      and ${orders.status} in ('awaiting_payment', 'paid', 'queued', 'printing', 'qc', 'packed', 'shipped')
  )`;

  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const files = await db
      .select({
        id: modelFiles.id,
        format: modelFiles.format,
        storageKey: modelFiles.storageKey,
        previewStorageKey: modelFiles.previewStorageKey,
      })
      .from(modelFiles)
      .where(
        and(
          eq(modelFiles.sourceType, 'UPLOAD'),
          isNull(modelFiles.deletedAt),
          lte(modelFiles.expiresAt, now),
          sql`not ${openOrderUses}`,
        ),
      )
      .limit(batchSize);
    if (files.length === 0) break;

    for (const file of files) {
      const shared = new Set<string>();
      if (file.previewStorageKey) shared.add(file.previewStorageKey);

      await db.transaction(async (tx) => {
        const slices = await tx
          .delete(sliceResults)
          .where(eq(sliceResults.modelFileId, file.id))
          .returning({ outputStorageKey: sliceResults.outputStorageKey, partsJson: sliceResults.partsJson });
        for (const s of slices) {
          if (s.outputStorageKey) shared.add(s.outputStorageKey);
          // Order G-code retention empties purged keys to ''; an empty key names no object.
          for (const p of s.partsJson) if (p.outputStorageKey) shared.add(p.outputStorageKey);
        }
        const carts = await tx
          .delete(cartItems)
          .where(eq(cartItems.modelFileId, file.id))
          .returning({ id: cartItems.id });
        await tx
          .update(modelFiles)
          .set({
            deletedAt: now,
            previewStorageKey: null,
            // The name a customer gave a file is personal data too (M10-Q10).
            originalFilename: `deleted-${file.id.slice(0, 8)}.${file.format}`,
          })
          .where(eq(modelFiles.id, file.id));
        result.sliceResults += slices.length;
        result.cartItems += carts.length;
      });

      // The upload key carries the file id, so it is never shared.
      const keys = [file.storageKey];
      for (const key of shared) if (!(await stillReferenced(db, key))) keys.push(key);
      for (const key of keys) {
        try {
          await storage.deleteObject(key);
          result.objects += 1;
        } catch (err) {
          result.errors.push(key);
          console.warn(`[retention] could not delete ${key}:`, err instanceof Error ? err.message : err);
        }
      }
      result.files += 1;
    }
  }

  await db.insert(auditLogs).values({
    actorId: null,
    action: 'retention.uploads',
    entityType: 'retention',
    entityId: now.toISOString().slice(0, 10),
    // Counts only: file names and owners are customer data.
    payloadJson: { ...result, errors: result.errors.length },
  });
  return result;
}

/**
 * A content-addressed object some live row still needs. A slice row whose G-code was purged
 * (`gcode_purged_at`) no longer counts, whatever its key columns say.
 */
export async function stillReferenced(db: Database, key: string): Promise<boolean> {
  // A purged part keeps `outputStorageKey: ''`. It names no object, so fail closed: never delete it.
  if (!key) return true;
  const [preview] = await db
    .select({ id: modelFiles.id })
    .from(modelFiles)
    .where(and(eq(modelFiles.previewStorageKey, key), isNull(modelFiles.deletedAt)))
    .limit(1);
  if (preview) return true;
  const [slice] = await db
    .select({ id: sliceResults.id })
    .from(sliceResults)
    .where(
      and(
        isNull(sliceResults.gcodePurgedAt),
        sql`(${sliceResults.outputStorageKey} = ${key} or ${sliceResults.partsJson} @> ${JSON.stringify([{ outputStorageKey: key }])}::jsonb)`,
      ),
    )
    .limit(1);
  if (slice) return true;
  const [job] = await db
    .select({ id: productionJobs.id })
    .from(productionJobs)
    .where(and(eq(productionJobs.gcodeStorageKey, key), ne(productionJobs.status, 'COMPLETED')))
    .limit(1);
  return Boolean(job);
}
