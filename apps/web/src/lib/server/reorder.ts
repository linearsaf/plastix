import {
  cartItems,
  carts,
  type Database,
  filaments,
  materials,
  modelFiles,
  orderItems,
  orders,
  printerNozzles,
  qualityPresets,
  sliceResults,
} from '@plastix/db';
import { type SliceJobData, sliceJobData } from '@plastix/queue';
import { and, eq, inArray } from 'drizzle-orm';
import {
  addLibraryItemToCart,
  CartInputError,
  CartNotFoundError,
  type CartSnapshot,
  getCartSnapshot,
} from './cart.ts';
import { filamentOffered } from './filament-stock.ts';
import { recordFunnelEvent } from './funnel.ts';
import { latestPricingConfig } from './price.ts';

export class ReorderError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 409) {
    super(code);
    this.name = 'ReorderError';
    this.code = code;
    this.status = status;
  }
}

export type SkipReason = 'file_deleted' | 'unavailable' | 'colour_unavailable' | 'needs_review';
export type ReorderResult = { added: number; skipped: Array<{ title: string; reason: SkipReason }> };

type Snapshot = { materialCode?: unknown; presetCode?: unknown; slotFilamentIds?: unknown };
const snap = (json: unknown) => (json ?? {}) as Snapshot;
const slotIdsOf = (json: unknown): string[] => {
  const ids = snap(json).slotFilamentIds;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
};

/**
 * "Pesan lagi" (PRD §8): a finished order goes back into the cart. Library lines take today's
 * curated price and stock. Upload lines reuse the customer's file and settings but arrive with an
 * expired quote, so checkout waits until they are re-sliced on the latest profile ("Hitung ulang").
 * Lines that cannot be printed any more are skipped with a reason.
 */
export async function reorderOrder(
  db: Database,
  userId: string,
  orderNumber: string,
): Promise<ReorderResult> {
  const [order] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumber)).limit(1);
  if (!order || order.userId !== userId) throw new ReorderError('not_found', 404);
  if (order.status !== 'completed') throw new ReorderError('not_reorderable');

  const lines = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const result: ReorderResult = { added: 0, skipped: [] };
  const skip = (title: string, reason: SkipReason) => result.skipped.push({ title, reason });

  for (const line of lines) {
    if (line.itemType === 'LIBRARY_PRINT') {
      const s = snap(line.pricingSnapshotJson);
      const slots = slotIdsOf(line.pricingSnapshotJson);
      if (!line.catalogItemId || typeof s.materialCode !== 'string' || typeof s.presetCode !== 'string') {
        skip(line.title, 'unavailable');
        continue;
      }
      try {
        await addLibraryItemToCart(db, userId, {
          catalogItemId: line.catalogItemId,
          materialCode: s.materialCode,
          presetCode: s.presetCode,
          quantity: line.quantity,
          ...(slots.length > 1
            ? { filamentIds: slots }
            : line.filamentId
              ? { filamentId: line.filamentId }
              : {}),
        });
        result.added += 1;
      } catch (err) {
        if (err instanceof CartInputError || err instanceof CartNotFoundError)
          skip(line.title, 'unavailable');
        else throw err;
      }
      continue;
    }
    if (line.itemType !== 'UPLOAD_PRINT') continue;

    const [file] = line.modelFileId
      ? await db.select().from(modelFiles).where(eq(modelFiles.id, line.modelFileId)).limit(1)
      : [];
    if (!file || file.deletedAt) {
      skip(line.title, 'file_deleted');
      continue;
    }
    // Priced by a reviewer and sliced by hand: it needs a new review, not a re-slice.
    if (line.isPriceOverridden) {
      skip(line.title, 'needs_review');
      continue;
    }
    const [slice] = line.sliceResultId
      ? await db.select().from(sliceResults).where(eq(sliceResults.id, line.sliceResultId)).limit(1)
      : [];
    if (!slice) {
      skip(line.title, 'file_deleted');
      continue;
    }
    const slots = slotIdsOf(line.pricingSnapshotJson);
    const wanted = [...new Set(slots.length > 0 ? slots : line.filamentId ? [line.filamentId] : [])];
    const offered =
      wanted.length > 0
        ? await db
            .select({ id: filaments.id })
            .from(filaments)
            .where(and(inArray(filaments.id, wanted), filamentOffered()))
        : [];
    if (wanted.length === 0 || offered.length < wanted.length) {
      skip(line.title, 'colour_unavailable');
      continue;
    }

    await db.transaction(async (tx) => {
      await tx.insert(carts).values({ userId }).onConflictDoNothing({ target: carts.userId });
      const [cart] = await tx.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId));
      if (!cart) throw new Error('cart row missing');
      await tx.insert(cartItems).values({
        cartId: cart.id,
        itemType: 'UPLOAD_PRINT',
        modelFileId: file.id,
        sliceResultId: slice.id,
        filamentId: line.filamentId ?? wanted[0] ?? null,
        slotFilamentIds: slots.length > 1 ? slots : [],
        presetId: line.presetId ?? slice.presetId,
        quantity: line.quantity,
        scaleFactor: slice.scaleFactorBp / 10_000,
        // Held until re-sliced on today's profile.
        quoteExpiresAt: new Date(),
      });
    });
    await recordFunnelEvent(db, 'cart_added', { sessionId: userId, userId, refId: file.id });
    result.added += 1;
  }
  return result;
}

/** `auto` or `x,y,z` (see `normalizeRotation`) back to the rotation the slice was made with. */
function rotationOf(orientationHash: string): [number, number, number] | null {
  if (orientationHash === 'auto') return null;
  const parts = orientationHash.split(',').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return [parts[0] as number, parts[1] as number, parts[2] as number];
}

async function ownLine(db: Database, userId: string, cartItemId: string) {
  const [row] = await db
    .select({ item: cartItems })
    .from(cartItems)
    .innerJoin(carts, eq(carts.id, cartItems.cartId))
    .where(and(eq(cartItems.id, cartItemId), eq(carts.userId, userId)))
    .limit(1);
  if (!row) throw new ReorderError('not_found', 404);
  return row.item;
}

/**
 * "Hitung ulang": queues a fresh slice of an upload line with exactly its earlier settings. The
 * worker slices with the current profile, so a changed profile yields a new result (PRD §6).
 */
export async function startRequote(
  db: Database,
  userId: string,
  cartItemId: string,
  deps: { enqueue: (data: SliceJobData) => Promise<string> },
): Promise<{ jobId: string }> {
  const item = await ownLine(db, userId, cartItemId);
  if (item.itemType !== 'UPLOAD_PRINT' || !item.sliceResultId) throw new ReorderError('not_requotable');
  const [row] = await db
    .select({
      slice: sliceResults,
      materialCode: materials.code,
      presetCode: qualityPresets.code,
      nozzleMm: printerNozzles.diameterMm,
      deletedAt: modelFiles.deletedAt,
    })
    .from(sliceResults)
    .innerJoin(materials, eq(materials.id, sliceResults.materialId))
    .innerJoin(qualityPresets, eq(qualityPresets.id, sliceResults.presetId))
    .innerJoin(printerNozzles, eq(printerNozzles.id, sliceResults.nozzleId))
    .innerJoin(modelFiles, eq(modelFiles.id, sliceResults.modelFileId))
    .where(eq(sliceResults.id, item.sliceResultId))
    .limit(1);
  if (!row || row.deletedAt) throw new ReorderError('file_deleted', 410);
  const data = sliceJobData.safeParse({
    modelFileId: row.slice.modelFileId,
    materialCode: row.materialCode,
    presetCode: row.presetCode,
    nozzleMm: row.nozzleMm,
    scaleFactorBp: row.slice.scaleFactorBp,
    rotationDeg: rotationOf(row.slice.orientationHash),
    source: 'upload',
  });
  if (!data.success) throw new ReorderError('not_requotable');
  return { jobId: await deps.enqueue(data.data) };
}

export type RequoteJob =
  | { state: 'pending' }
  | { state: 'failed' }
  | { state: 'done'; modelFileId: string; sliceResultId: string | null };

/** Puts the finished re-slice on the cart line with a fresh quote window. */
export async function finishRequote(
  db: Database,
  userId: string,
  cartItemId: string,
  jobId: string,
  deps: { jobResult: (jobId: string) => Promise<RequoteJob> },
): Promise<{ state: 'pending' } | { state: 'done'; cart: CartSnapshot }> {
  const item = await ownLine(db, userId, cartItemId);
  const job = await deps.jobResult(jobId);
  if (job.state === 'pending') return { state: 'pending' };
  if (job.state === 'failed' || !job.sliceResultId) throw new ReorderError('requote_failed', 422);
  if (job.modelFileId !== item.modelFileId) throw new ReorderError('job_mismatch', 409);
  const [slice] = await db
    .select({ id: sliceResults.id, modelFileId: sliceResults.modelFileId })
    .from(sliceResults)
    .where(eq(sliceResults.id, job.sliceResultId))
    .limit(1);
  if (!slice || slice.modelFileId !== item.modelFileId) throw new ReorderError('job_mismatch', 409);
  const config = await latestPricingConfig(db);
  await db
    .update(cartItems)
    .set({
      sliceResultId: slice.id,
      quoteExpiresAt: new Date(Date.now() + config.quoteValidityDays * 86_400_000),
    })
    .where(eq(cartItems.id, cartItemId));
  return { state: 'done', cart: await getCartSnapshot(db, userId) };
}
