import { cartItems, carts, type Database, modelFiles } from '@taktils/db';
import { eq } from 'drizzle-orm';

const MAX_QUANTITY = 100;

function cartLineKey(row: typeof cartItems.$inferSelect): string {
  return JSON.stringify([
    row.itemType,
    row.modelFileId,
    row.catalogItemId,
    row.sliceResultId,
    row.assessmentId,
    row.filamentId,
    row.presetId,
    Math.round(row.scaleFactor * 10_000),
    row.slotFilamentIds,
  ]);
}

/**
 * Moves what an anonymous visitor made into the account they just signed in to or created (PRD §8):
 * their uploads, and their cart (moved whole, or its items merged into the account's cart while
 * deduplicating identical lines). Runs before Better Auth deletes the anonymous user.
 */
export async function mergeAnonymousData(db: Database, fromUserId: string, toUserId: string): Promise<void> {
  if (fromUserId === toUserId) return;
  await db.transaction(async (tx) => {
    await tx.update(modelFiles).set({ ownerId: toUserId }).where(eq(modelFiles.ownerId, fromUserId));
    const [anonCart] = await tx.select().from(carts).where(eq(carts.userId, fromUserId));
    if (!anonCart) return;
    const [ownCart] = await tx.select().from(carts).where(eq(carts.userId, toUserId));
    if (!ownCart) {
      await tx.update(carts).set({ userId: toUserId }).where(eq(carts.id, anonCart.id));
      return;
    }

    const ownRows = await tx.select().from(cartItems).where(eq(cartItems.cartId, ownCart.id));
    const ownByKey = new Map(ownRows.map((row) => [cartLineKey(row), row]));
    const anonRows = await tx.select().from(cartItems).where(eq(cartItems.cartId, anonCart.id));

    for (const anonRow of anonRows) {
      const key = cartLineKey(anonRow);
      const existing = ownByKey.get(key);
      if (existing) {
        const mergedQty = Math.min(MAX_QUANTITY, existing.quantity + anonRow.quantity);
        await tx.update(cartItems).set({ quantity: mergedQty }).where(eq(cartItems.id, existing.id));
        await tx.delete(cartItems).where(eq(cartItems.id, anonRow.id));
        existing.quantity = mergedQty;
      } else {
        await tx.update(cartItems).set({ cartId: ownCart.id }).where(eq(cartItems.id, anonRow.id));
        ownByKey.set(key, { ...anonRow, cartId: ownCart.id });
      }
    }

    await tx.delete(carts).where(eq(carts.id, anonCart.id));
  });
}
