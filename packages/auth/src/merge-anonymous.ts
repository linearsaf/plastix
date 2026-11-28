import { cartItems, carts, type Database, modelFiles } from '@plastix/db';
import { eq } from 'drizzle-orm';

/**
 * Moves what an anonymous visitor made into the account they just signed in to or created (PRD §8):
 * their uploads, and their cart (moved whole, or its items merged into the account's cart).
 * Runs before Better Auth deletes the anonymous user, whose cart would otherwise cascade away.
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
    await tx.update(cartItems).set({ cartId: ownCart.id }).where(eq(cartItems.cartId, anonCart.id));
    await tx.delete(carts).where(eq(carts.id, anonCart.id));
  });
}
