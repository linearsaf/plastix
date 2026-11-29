// @vitest-environment node
import {
  assessments,
  cartItems,
  carts,
  catalogItems,
  categories,
  filaments,
  funnelEvents,
  licenses,
  materials,
  modelFiles,
  printerNozzles,
  printers,
  qualityPresets,
  seed,
  sliceResults,
  user,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listReviews } from './admin/admin-reviews.ts';
import {
  addLibraryItemToCart,
  addUploadItemToCart,
  CartInputError,
  CartNotFoundError,
  deleteCartItem,
  getCartSnapshot,
  requestReReview,
  updateCartItem,
} from './cart.ts';

describe.skipIf(!dockerAvailable)('cart service', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    await seed(ctx.db);
  }, 180_000);

  afterAll(async () => {
    await ctx?.stop();
  });

  async function setupCatalogFixture() {
    await ctx.db
      .insert(user)
      .values([
        { id: 'cart-u1', name: 'Buyer 1', email: 'buyer1@example.test', role: 'customer' },
        { id: 'cart-u2', name: 'Buyer 2', email: 'buyer2@example.test', role: 'customer' },
      ])
      .onConflictDoNothing();

    const [printer] = await ctx.db.select().from(printers).limit(1);
    const [nozzle] = await ctx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [cat] = await ctx.db.select().from(categories).limit(1);
    const [plaHijau] = await ctx.db.select().from(filaments).where(eq(filaments.slug, 'pla-hijau'));
    const [plaSilk] = await ctx.db.select().from(filaments).where(eq(filaments.slug, 'pla-silk-emas'));
    const [petgPutih] = await ctx.db.select().from(filaments).where(eq(filaments.slug, 'petg-putih'));
    if (!printer || !nozzle || !pla || !standar || !cat || !plaHijau || !plaSilk || !petgPutih) {
      throw new Error('seed incomplete');
    }

    await ctx.db.update(filaments).set({ pricePerKgIdr: 420_000 }).where(eq(filaments.id, plaSilk.id));

    const [model] = await ctx.db
      .insert(modelFiles)
      .values({
        originalFilename: 'lamp.3mf',
        sha256: 'c'.repeat(64),
        format: '3mf',
        sizeBytes: 2500,
        storageKey: 'catalog/lamp/lamp.3mf',
        sourceType: 'CATALOG',
      })
      .returning();
    const [lic] = await ctx.db.insert(licenses).values({ type: 'SAF_OWNED' }).returning();
    if (!model || !lic) throw new Error('fixture insert failed');

    await ctx.db.insert(sliceResults).values({
      modelFileId: model.id,
      printerId: printer.id,
      nozzleId: nozzle.id,
      presetId: standar.id,
      materialId: pla.id,
      scaleFactorBp: 10_000,
      orientationHash: 'auto',
      profileVersion: '02.09.02.62+stock',
      slotCount: 2,
      slotWeightsJson: [30, 20],
      filamentWeightG: 50,
      printTimeSeconds: 3600,
    });

    const [item] = await ctx.db
      .insert(catalogItems)
      .values({
        title: 'Lampu Meja Minimalis',
        slug: `lampu-meja-${Date.now()}`,
        description: 'Lampu LED meja.',
        primaryCategoryId: cat.id,
        modelFileId: model.id,
        licenseId: lic.id,
        allowedPresetIds: [],
        allowedMaterialCodes: ['PLA'],
        designSource: 'SAF_OWNED',
        ipCleared: true,
        noFoodSafeClaim: true,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      })
      .returning();
    if (!item) throw new Error('catalog item failed');

    return { item, plaHijau, plaSilk, petgPutih };
  }

  it('adds curated library items, merges duplicate lines, computes multi-slot price, and enforces ownership', async () => {
    const { item, plaHijau, plaSilk, petgPutih } = await setupCatalogFixture();

    const first = await addLibraryItemToCart(ctx.db, 'cart-u1', {
      catalogItemId: item.id,
      materialCode: 'PLA',
      presetCode: 'standar',
      filamentId: plaSilk.id,
      filamentIds: [plaSilk.id, plaHijau.id],
      quantity: 1,
    });
    expect(first.itemCount).toBe(1);
    expect(first.items[0]).toMatchObject({
      catalogItemId: item.id,
      materialCode: 'PLA',
      presetCode: 'standar',
      slotFilamentIds: [plaSilk.id, plaHijau.id],
      quantity: 1,
      weightG: 50,
    });

    // Duplicate selection merges quantity rather than inserting a second row
    const merged = await addLibraryItemToCart(ctx.db, 'cart-u1', {
      catalogItemId: item.id,
      materialCode: 'PLA',
      presetCode: 'standar',
      filamentId: plaSilk.id,
      filamentIds: [plaSilk.id, plaHijau.id],
      quantity: 2,
    });
    expect(merged.items).toHaveLength(1);
    expect(merged.itemCount).toBe(3);

    const events = await ctx.db.select().from(funnelEvents).where(eq(funnelEvents.refId, item.id));
    expect(events).toHaveLength(2);

    // Rejects uncurated PETG + detail, disallowed material, and cross-material filament
    await expect(
      addLibraryItemToCart(ctx.db, 'cart-u1', {
        catalogItemId: item.id,
        materialCode: 'PETG',
        presetCode: 'detail',
        quantity: 1,
      }),
    ).rejects.toThrow(CartInputError);
    await expect(
      addLibraryItemToCart(ctx.db, 'cart-u1', {
        catalogItemId: item.id,
        materialCode: 'PLA',
        presetCode: 'standar',
        filamentId: petgPutih.id,
        quantity: 1,
      }),
    ).rejects.toThrow(CartInputError);

    const lineId = merged.items[0]?.id ?? '';
    await expect(updateCartItem(ctx.db, 'cart-u2', lineId, 5)).rejects.toThrow(CartNotFoundError);
    await expect(deleteCartItem(ctx.db, 'cart-u2', lineId)).rejects.toThrow(CartNotFoundError);

    const updated = await updateCartItem(ctx.db, 'cart-u1', lineId, 4);
    expect(updated.itemCount).toBe(4);

    const afterDelete = await deleteCartItem(ctx.db, 'cart-u1', lineId);
    expect(afterDelete.items).toHaveLength(0);
    expect((await getCartSnapshot(ctx.db, 'cart-u1')).itemCount).toBe(0);
    expect(afterDelete.checkoutBlockedReasons).toEqual(['empty']);
  });

  it('supports mixed UPLOAD_PRINT items, MANUAL_REVIEW holds, and expired quotes', async () => {
    const { item, plaHijau } = await setupCatalogFixture();
    await addLibraryItemToCart(ctx.db, 'cart-u2', {
      catalogItemId: item.id,
      materialCode: 'PLA',
      presetCode: 'standar',
      filamentId: plaHijau.id,
      quantity: 1,
    });

    const [printer] = await ctx.db.select().from(printers).limit(1);
    const [reviewModel] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: 'cart-u2',
        originalFilename: 'custom-part.stl',
        sha256: 'd'.repeat(64),
        format: 'stl',
        sizeBytes: 1200,
        storageKey: 'uploads/custom-part.stl',
        dimXMm: 40,
        dimYMm: 50,
        dimZMm: 30,
        sourceType: 'UPLOAD',
      })
      .returning();
    if (!printer || !reviewModel) throw new Error('upload fixture failed');

    const [assessment] = await ctx.db
      .insert(assessments)
      .values({
        modelFileId: reviewModel.id,
        printerId: printer.id,
        nozzleDiameterMm: 0.4,
        materialCode: 'PLA',
        scaleFactor: 1,
        status: 'MANUAL_REVIEW',
        checksJson: { checks: [], parts: [] },
      })
      .returning();
    if (!assessment) throw new Error('assessment insert failed');

    const mixed = await addUploadItemToCart(
      ctx.db,
      { user: { id: 'cart-u2' } },
      {
        itemType: 'UPLOAD_PRINT',
        modelFileId: reviewModel.id,
        assessmentId: assessment.id,
        materialCode: 'PLA',
        presetCode: 'standar',
        scaleFactorBp: 10_000,
        quantity: 1,
        quoteExpiresAt: new Date(Date.now() - 60_000).toISOString(),
      },
    );

    expect(mixed.items).toHaveLength(2);
    // A review item waits for the reviewer; the cart's own quote window does not apply to it (M9-Q4).
    expect(mixed.checkoutBlockedReasons).toEqual(['needs_review']);

    // A sliced upload whose quote ran out is held until it is re-quoted.
    const [nozzle] = await ctx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [slicedModel] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: 'cart-u2',
        originalFilename: 'sliced-part.stl',
        sha256: 'f'.repeat(64),
        format: 'stl',
        sizeBytes: 900,
        storageKey: 'uploads/sliced-part.stl',
        sourceType: 'UPLOAD',
      })
      .returning();
    if (!nozzle || !pla || !standar || !slicedModel) throw new Error('sliced fixture failed');
    const [slice] = await ctx.db
      .insert(sliceResults)
      .values({
        modelFileId: slicedModel.id,
        printerId: printer.id,
        nozzleId: nozzle.id,
        presetId: standar.id,
        materialId: pla.id,
        filamentWeightG: 12,
        printTimeSeconds: 1800,
      })
      .returning();
    if (!slice) throw new Error('slice insert failed');
    const expired = await addUploadItemToCart(
      ctx.db,
      { user: { id: 'cart-u2' } },
      {
        itemType: 'UPLOAD_PRINT',
        modelFileId: slicedModel.id,
        sliceResultId: slice.id,
        materialCode: 'PLA',
        presetCode: 'standar',
        scaleFactorBp: 10_000,
        quantity: 1,
        quoteExpiresAt: new Date(Date.now() - 60_000).toISOString(),
      },
    );
    expect(expired.items).toHaveLength(3);
    expect(expired.checkoutBlockedReasons).toEqual(expect.arrayContaining(['needs_review', 'quote_expired']));
  });

  describe('re-requesting an expired review price', () => {
    let seq = 0;
    const NOW = new Date('2026-12-01T00:00:00Z');

    /** An approved review line in `owner`'s cart whose price expires at `expiresAt`. */
    async function approvedReview(owner: string, expiresAt: Date, anonymous = false) {
      seq += 1;
      await ctx.db
        .insert(user)
        .values({ id: owner, name: owner, email: `${owner}@example.test`, isAnonymous: anonymous })
        .onConflictDoNothing();
      const [printer] = await ctx.db.select().from(printers).limit(1);
      const [standar] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
      const [hijau] = await ctx.db.select().from(filaments).where(eq(filaments.slug, 'pla-hijau'));
      if (!printer || !standar || !hijau) throw new Error('seed incomplete');
      const [model] = await ctx.db
        .insert(modelFiles)
        .values({
          ownerId: owner,
          originalFilename: `rr-${seq}.stl`,
          sha256: String(seq).padStart(64, 'e'),
          format: 'stl',
          sizeBytes: 900,
          storageKey: `uploads/rr-${seq}.stl`,
          sourceType: 'UPLOAD',
        })
        .returning();
      if (!model) throw new Error('model');
      const [assessment] = await ctx.db
        .insert(assessments)
        .values({
          modelFileId: model.id,
          printerId: printer.id,
          nozzleDiameterMm: 0.4,
          materialCode: 'PLA',
          status: 'MANUAL_REVIEW',
          checksJson: { checks: [], parts: [] },
          overridePriceIdr: 85_000,
          overrideWeightG: 80,
          overrideTimeSeconds: 14_400,
          overrideExpiresAt: expiresAt,
          reviewedAt: new Date('2026-11-20T00:00:00Z'),
        })
        .returning();
      if (!assessment) throw new Error('assessment');
      await ctx.db.insert(carts).values({ userId: owner }).onConflictDoNothing({ target: carts.userId });
      const [cart] = await ctx.db.select().from(carts).where(eq(carts.userId, owner));
      if (!cart) throw new Error('cart');
      const [line] = await ctx.db
        .insert(cartItems)
        .values({
          cartId: cart.id,
          itemType: 'UPLOAD_PRINT',
          modelFileId: model.id,
          assessmentId: assessment.id,
          filamentId: hijau.id,
          presetId: standar.id,
          quantity: 2,
        })
        .returning();
      if (!line) throw new Error('line');
      return { assessment, line };
    }

    it('puts an expired line back in review and keeps the old price as a suggestion', async () => {
      const { assessment, line } = await approvedReview('rr-a', new Date(NOW.getTime() - 5 * 86_400_000));
      const snap = await requestReReview(ctx.db, 'rr-a', line.id, { now: NOW });
      expect(snap.items[0]).toMatchObject({
        needsReview: true,
        quoteExpired: false,
        priceOverridden: false,
        linePriceIdr: 0,
      });
      expect(snap.checkoutBlockedReasons).toEqual(['needs_review']);

      const [row] = await ctx.db.select().from(assessments).where(eq(assessments.id, assessment.id));
      expect(row).toMatchObject({ reviewedAt: null, overrideExpiresAt: null, overridePriceIdr: 85_000 });

      const entry = (await listReviews(ctx.db)).pending.find((r) => r.assessmentId === assessment.id);
      expect(entry).toMatchObject({
        suggestedUnitPriceIdr: 85_000,
        suggestedWeightG: 80,
        suggestedTimeSeconds: 14_400,
      });

      // A second request while waiting changes nothing.
      const again = await requestReReview(ctx.db, 'rr-a', line.id, { now: NOW });
      expect(again.items[0]).toMatchObject({ needsReview: true });
    });

    it('lets an anonymous owner re-request', async () => {
      const { line } = await approvedReview('rr-anon', new Date(NOW.getTime() - 86_400_000), true);
      const snap = await requestReReview(ctx.db, 'rr-anon', line.id, { now: NOW });
      expect(snap.items[0]).toMatchObject({ needsReview: true });
    });

    it('treats another customer’s line as not found', async () => {
      const { line } = await approvedReview('rr-b', new Date(NOW.getTime() - 86_400_000));
      await ctx.db
        .insert(user)
        .values({ id: 'rr-thief', name: 'Thief', email: 'rr-thief@example.test' })
        .onConflictDoNothing();
      await expect(requestReReview(ctx.db, 'rr-thief', line.id, { now: NOW })).rejects.toBeInstanceOf(
        CartNotFoundError,
      );
    });

    it('refuses a price that is still valid', async () => {
      const { line } = await approvedReview('rr-c', new Date(NOW.getTime() + 4 * 86_400_000));
      const error = await requestReReview(ctx.db, 'rr-c', line.id, { now: NOW }).catch((e) => e);
      expect(error).toBeInstanceOf(CartInputError);
      expect(error.message).toBe('not_expired_review');
    });
  });
});
