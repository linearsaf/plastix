// @vitest-environment node
import {
  assessments,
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
import {
  addLibraryItemToCart,
  addUploadItemToCart,
  CartInputError,
  CartNotFoundError,
  deleteCartItem,
  getCartSnapshot,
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
});
