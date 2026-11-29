// @vitest-environment node
import {
  assessments,
  cartItems,
  carts,
  catalogItems,
  categories,
  filaments,
  licenses,
  materials,
  modelFiles,
  orderItems,
  orders,
  printerNozzles,
  printers,
  qualityPresets,
  sliceResults,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import type { SliceJobData } from '@plastix/queue';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { adminFixtures, CUSTOMER } from './admin/test-fixtures.ts';
import { getCartSnapshot } from './cart.ts';
import { MAX_QUANTITY } from './price.ts';
import { finishRequote, ReorderError, reorderOrder, startRequote } from './reorder.ts';

describe.skipIf(!dockerAvailable)('Pesan lagi and requote (M9 Task 11)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let fx: Awaited<ReturnType<typeof adminFixtures>>;
  let seq = 0;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    fx = await adminFixtures(ctx.db);
  }, 180_000);

  afterAll(async () => ctx?.stop());

  async function ids() {
    const [printer] = await ctx.db.select().from(printers).limit(1);
    const [nozzle] = await ctx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [cat] = await ctx.db.select().from(categories).limit(1);
    if (!printer || !nozzle || !pla || !standar || !cat) throw new Error('seed incomplete');
    return { printer, nozzle, pla, standar, cat };
  }

  /** A published catalog model with a curated PLA Standar pre-slice. */
  async function catalogItem() {
    seq += 1;
    const { printer, nozzle, pla, standar, cat } = await ids();
    const [model] = await ctx.db
      .insert(modelFiles)
      .values({
        originalFilename: `stand-${seq}.stl`,
        sha256: String(seq).padStart(64, 'e'),
        format: 'stl',
        sizeBytes: 100,
        storageKey: `catalog/stand-${seq}.stl`,
        sourceType: 'CATALOG',
      })
      .returning();
    const [lic] = await ctx.db.insert(licenses).values({ type: 'SAF_OWNED' }).returning();
    if (!model || !lic) throw new Error('catalog model');
    await ctx.db.insert(sliceResults).values({
      modelFileId: model.id,
      printerId: printer.id,
      nozzleId: nozzle.id,
      presetId: standar.id,
      materialId: pla.id,
      filamentWeightG: 30,
      printTimeSeconds: 3000,
    });
    const [item] = await ctx.db
      .insert(catalogItems)
      .values({
        title: `Stand ${seq}`,
        slug: `stand-reorder-${seq}`,
        description: 'Stand',
        primaryCategoryId: cat.id,
        modelFileId: model.id,
        licenseId: lic.id,
        allowedMaterialCodes: ['PLA'],
        designSource: 'SAF_OWNED',
        ipCleared: true,
        noFoodSafeClaim: true,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      })
      .returning();
    if (!item) throw new Error('catalog item');
    return item;
  }

  /** A completed order: the fixture's two-colour upload line plus a real library line. */
  async function completedOrder() {
    const { order, model, slice } = await fx.createPaidOrder();
    const item = await catalogItem();
    const { standar } = await ids();
    await ctx.db
      .update(orderItems)
      .set({
        catalogItemId: item.id,
        presetId: standar.id,
        filamentId: fx.hijauId,
        quantity: 3,
        pricingSnapshotJson: { materialCode: 'PLA', presetCode: 'standar', slotFilamentIds: [fx.hijauId] },
      })
      .where(and(eq(orderItems.orderId, order.id), eq(orderItems.itemType, 'LIBRARY_PRINT')));
    await ctx.db
      .update(orderItems)
      .set({
        pricingSnapshotJson: {
          materialCode: 'PLA',
          presetCode: 'standar',
          slotFilamentIds: [fx.hijauId, fx.merahId],
        },
      })
      .where(and(eq(orderItems.orderId, order.id), eq(orderItems.itemType, 'UPLOAD_PRINT')));
    await ctx.db.update(orders).set({ status: 'completed' }).where(eq(orders.id, order.id));
    return { order, model, slice, item };
  }

  const clearCart = async () => {
    const [cart] = await ctx.db.select().from(carts).where(eq(carts.userId, CUSTOMER));
    if (cart) await ctx.db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  };

  it('puts a finished order back in the cart: library at today’s price, upload held for a fresh quote', async () => {
    await clearCart();
    const { order, slice } = await completedOrder();
    const result = await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
    expect(result).toEqual({ added: 2, skipped: [] });

    const snap = await getCartSnapshot(ctx.db, CUSTOMER);
    const upload = snap.items.find((i) => i.itemType === 'UPLOAD_PRINT');
    const library = snap.items.find((i) => i.itemType === 'LIBRARY_PRINT');
    expect(upload).toMatchObject({
      quantity: 2,
      quoteExpired: true,
      slotFilamentIds: [fx.hijauId, fx.merahId],
    });
    expect(library).toMatchObject({ quantity: 3, quoteExpired: false, filamentId: fx.hijauId });
    expect(library?.linePriceIdr).toBeGreaterThan(0);
    expect(snap.checkoutBlockedReasons).toContain('quote_expired');
    const [row] = await ctx.db.select().from(cartItems).where(eq(cartItems.sliceResultId, slice.id));
    expect(row).toBeDefined();
  });

  it('reordering twice adds quantity to the same upload line', async () => {
    await clearCart();
    const { order, model } = await completedOrder();
    await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
    await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
    const lines = await ctx.db.select().from(cartItems).where(eq(cartItems.modelFileId, model.id));
    expect(lines).toHaveLength(1);
    expect(lines[0]?.quantity).toBe(Math.min(MAX_QUANTITY, 4));
    expect(lines[0]?.quoteExpiresAt?.getTime() ?? 0).toBeLessThanOrEqual(Date.now());
    const snap = await getCartSnapshot(ctx.db, CUSTOMER);
    expect(snap.checkoutBlockedReasons).toContain('quote_expired');
  });

  it('keeps a reviewed line (assessment) and a different-colour line separate from the reorder', async () => {
    await clearCart();
    const { order, model } = await completedOrder();
    await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
    const [printer] = await ctx.db.select().from(printers).limit(1);
    if (!printer) throw new Error('printer fixture missing');
    const [assessment] = await ctx.db
      .insert(assessments)
      .values({
        modelFileId: model.id,
        printerId: printer.id,
        nozzleDiameterMm: 0.4,
        materialCode: 'PLA',
        scaleFactor: 1,
        status: 'MANUAL_REVIEW',
        checksJson: { checks: [], parts: [] },
      })
      .returning();
    if (!assessment) throw new Error('assessment insert failed');
    const where = eq(cartItems.modelFileId, model.id);
    await ctx.db.update(cartItems).set({ assessmentId: assessment.id }).where(where);
    await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
    let lines = await ctx.db.select().from(cartItems).where(where);
    expect(lines).toHaveLength(2);
    expect(lines.filter((l) => l.assessmentId === null)).toHaveLength(1);

    // A line in another colour is not merged either.
    await ctx.db.delete(cartItems).where(and(where, eq(cartItems.assessmentId, assessment.id)));
    await ctx.db.update(cartItems).set({ filamentId: fx.merahId, slotFilamentIds: [] }).where(where);
    await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
    lines = await ctx.db.select().from(cartItems).where(where);
    expect(lines).toHaveLength(2);
  });

  it('only reorders the customer’s own finished orders', async () => {
    const { order } = await fx.createPaidOrder();
    await expect(reorderOrder(ctx.db, CUSTOMER, order.orderNumber)).rejects.toMatchObject({
      code: 'not_reorderable',
    });
    await expect(reorderOrder(ctx.db, 'someone-else', order.orderNumber)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('skips lines that can no longer be printed and says why', async () => {
    await clearCart();
    const { order, model, item } = await completedOrder();
    await ctx.db.update(modelFiles).set({ deletedAt: new Date() }).where(eq(modelFiles.id, model.id));
    await ctx.db.update(catalogItems).set({ status: 'ARCHIVED' }).where(eq(catalogItems.id, item.id));
    const result = await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
    expect(result.added).toBe(0);
    expect(result.skipped).toEqual(
      expect.arrayContaining([
        { title: 'Bracket', reason: 'file_deleted' },
        { title: 'Stand', reason: 'unavailable' },
      ]),
    );
  });

  it('skips a manually reviewed line and an upload whose colour is sold out', async () => {
    await clearCart();
    const { order, model } = await completedOrder();
    // The library line becomes a reviewer-priced upload of the same file (no server slice).
    await ctx.db
      .update(orderItems)
      .set({ itemType: 'UPLOAD_PRINT', modelFileId: model.id, sliceResultId: null, isPriceOverridden: true })
      .where(and(eq(orderItems.orderId, order.id), eq(orderItems.itemType, 'LIBRARY_PRINT')));
    await ctx.db
      .update(filaments)
      .set({ stockGrams: 0, reservedGrams: 0 })
      .where(eq(filaments.id, fx.merahId));
    try {
      const result = await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
      expect(result.skipped.map((s) => s.reason).sort()).toEqual(['colour_unavailable', 'needs_review']);
    } finally {
      await ctx.db.update(filaments).set({ stockGrams: 1000 }).where(eq(filaments.id, fx.merahId));
    }
  });

  it('re-slices an expired upload with the original settings and puts the new quote on the cart line', async () => {
    await clearCart();
    const { order, model, slice } = await completedOrder();
    await ctx.db.update(sliceResults).set({ orientationHash: '90,0,0' }).where(eq(sliceResults.id, slice.id));
    await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
    const [line] = await ctx.db.select().from(cartItems).where(eq(cartItems.modelFileId, model.id));
    if (!line) throw new Error('cart line');

    const enqueue = vi.fn(async (_data: SliceJobData) => 'slice-job-1');
    expect(await startRequote(ctx.db, CUSTOMER, line.id, { enqueue })).toEqual({ jobId: 'slice-job-1' });
    expect(enqueue).toHaveBeenCalledWith({
      modelFileId: model.id,
      materialCode: 'PLA',
      presetCode: 'standar',
      nozzleMm: 0.4,
      scaleFactorBp: 10_000,
      rotationDeg: [90, 0, 0],
      source: 'upload',
    });
    await expect(startRequote(ctx.db, 'someone-else', line.id, { enqueue })).rejects.toBeInstanceOf(
      ReorderError,
    );

    // The worker has not finished yet.
    const pending = await finishRequote(ctx.db, CUSTOMER, line.id, 'slice-job-1', {
      jobResult: async () => ({ state: 'pending' }),
    });
    expect(pending).toEqual({ state: 'pending' });

    // A fresh slice from the latest profile.
    const { printer, nozzle, pla, standar } = await ids();
    const [fresh] = await ctx.db
      .insert(sliceResults)
      .values({
        modelFileId: model.id,
        printerId: printer.id,
        nozzleId: nozzle.id,
        presetId: standar.id,
        materialId: pla.id,
        profileVersion: 'saf-2026-12',
        slotCount: 2,
        slotWeightsJson: [21, 6],
        filamentWeightG: 27,
        printTimeSeconds: 3900,
      })
      .returning();
    if (!fresh) throw new Error('fresh slice');
    await expect(
      finishRequote(ctx.db, CUSTOMER, line.id, 'slice-job-1', {
        jobResult: async () => ({ state: 'done', modelFileId: 'other', sliceResultId: fresh.id }),
      }),
    ).rejects.toMatchObject({ code: 'job_mismatch' });
    const done = await finishRequote(ctx.db, CUSTOMER, line.id, 'slice-job-1', {
      jobResult: async () => ({ state: 'done', modelFileId: model.id, sliceResultId: fresh.id }),
    });
    expect(done.state).toBe('done');
    const item = done.state === 'done' ? done.cart.items.find((i) => i.id === line.id) : undefined;
    expect(item).toMatchObject({ quoteExpired: false, weightG: 27, printTimeSeconds: 3900 });
    expect(done.state === 'done' && done.cart.checkoutBlockedReasons).not.toContain('quote_expired');
  });

  it('reports a re-slice that cannot be printed any more', async () => {
    await clearCart();
    const { order, model } = await completedOrder();
    await reorderOrder(ctx.db, CUSTOMER, order.orderNumber);
    const [line] = await ctx.db.select().from(cartItems).where(eq(cartItems.modelFileId, model.id));
    if (!line) throw new Error('cart line');
    await expect(
      finishRequote(ctx.db, CUSTOMER, line.id, 'slice-job-x', {
        jobResult: async () => ({ state: 'failed' }),
      }),
    ).rejects.toMatchObject({ code: 'requote_failed' });
  });
});
