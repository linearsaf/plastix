// @vitest-environment node
import { auditLogs, cartItems, carts, filaments, materials, printerNozzles, shopSettings } from '@taktils/db';
import { dockerAvailable, startMigratedDb } from '@taktils/db/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCartSnapshot } from '../cart.ts';
import { listCatalog } from '../catalog.ts';
import { latestPricingConfig, pickFilament } from '../price.ts';
import {
  adjustStock,
  createFilament,
  createPricingVersion,
  getShopSettings,
  listMaterials,
  listPricing,
  listPrinters,
  setNozzleActive,
  updateFilament,
  updatePrinter,
  updateShopSettings,
} from './admin-shop.ts';
import { adminFixtures, CUSTOMER, OWNER, STAFF } from './test-fixtures.ts';

describe.skipIf(!dockerAvailable)('printers, materials, pricing and settings (M9 Task 7)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let fx: Awaited<ReturnType<typeof adminFixtures>>;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    fx = await adminFixtures(ctx.db);
  }, 180_000);

  afterAll(async () => ctx?.stop());

  const audited = async (action: string) =>
    ctx.db.select().from(auditLogs).where(eq(auditLogs.action, action));

  it('lists the P1S with its four nozzles and keeps the customer nozzle active', async () => {
    const [printer] = await listPrinters(ctx.db);
    expect(printer?.nozzles.map((n) => n.diameterMm)).toEqual([0.2, 0.4, 0.6, 0.8]);
    const n06 = printer?.nozzles.find((n) => n.diameterMm === 0.6);
    const n04 = printer?.nozzles.find((n) => n.diameterMm === 0.4);
    if (!printer || !n06 || !n04) throw new Error('seed incomplete');

    await setNozzleActive(ctx.db, OWNER, n06.id, true);
    const [row] = await ctx.db.select().from(printerNozzles).where(eq(printerNozzles.id, n06.id));
    expect(row?.isActive).toBe(true);
    await expect(setNozzleActive(ctx.db, OWNER, n04.id, false)).rejects.toMatchObject({
      code: 'customer_nozzle_required',
    });

    await updatePrinter(ctx.db, OWNER, printer.id, { status: 'MAINTENANCE' });
    expect((await listPrinters(ctx.db))[0]?.status).toBe('MAINTENANCE');
    await updatePrinter(ctx.db, OWNER, printer.id, { status: 'ACTIVE' });
    expect(await audited('printer.update')).toHaveLength(2);
  });

  it('shows available and critical stock per colour', async () => {
    await ctx.db
      .update(filaments)
      .set({ stockGrams: 300, reservedGrams: 150, minThresholdGrams: 200 })
      .where(eq(filaments.id, fx.merahId));
    const pla = (await listMaterials(ctx.db)).find((m) => m.code === 'PLA');
    const merah = pla?.filaments.find((f) => f.id === fx.merahId);
    expect(merah).toMatchObject({ stockGrams: 300, reservedGrams: 150, availableGrams: 150, critical: true });
  });

  it('adds a colour with a valid hex and a unique slug', async () => {
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    if (!pla) throw new Error('PLA missing');
    const input = {
      materialId: pla.id,
      brand: 'Bambu',
      colorName: 'Ungu Muda',
      colorHex: '#8e6bbf',
      finish: 'matte' as const,
      pricePerKgIdr: 260_000,
      densityGCm3: 1.24,
      minThresholdGrams: 200,
    };
    await expect(createFilament(ctx.db, OWNER, { ...input, colorHex: 'ungu' })).rejects.toMatchObject({
      code: 'color_invalid',
    });
    const first = await createFilament(ctx.db, OWNER, input);
    const second = await createFilament(ctx.db, OWNER, input);
    expect(first.slug).toBe('pla-ungu-muda');
    expect(second.slug).toBe('pla-ungu-muda-2');
    // A new spool starts empty until stock is added, so customers do not see it yet.
    expect(first.stockGrams).toBe(0);

    await updateFilament(ctx.db, OWNER, first.id, { pricePerKgIdr: 275_000, colorHex: '#8E6BBF' });
    const [row] = await ctx.db.select().from(filaments).where(eq(filaments.id, first.id));
    expect(row).toMatchObject({ pricePerKgIdr: 275_000, colorHex: '#8e6bbf' });
  });

  it('adjusts stock with a reason and never below zero', async () => {
    const before = (await fx.filament(fx.hijauId))?.stockGrams ?? 0;
    await expect(
      adjustStock(ctx.db, STAFF, fx.hijauId, { deltaGrams: 1000, reason: ' ' }),
    ).rejects.toMatchObject({
      code: 'reason_required',
    });
    expect(await adjustStock(ctx.db, STAFF, fx.hijauId, { deltaGrams: 1000, reason: 'Spool baru' })).toBe(
      before + 1000,
    );
    await expect(
      adjustStock(ctx.db, STAFF, fx.hijauId, { deltaGrams: -(before + 2000), reason: 'Koreksi' }),
    ).rejects.toMatchObject({ code: 'stock_negative' });
    const [entry] = await ctx.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'stock.adjust'), eq(auditLogs.entityId, fx.hijauId)));
    expect(entry?.payloadJson).toMatchObject({
      deltaGrams: 1000,
      reason: 'Spool baru',
      stockGrams: before + 1000,
    });
  });

  it('hides colours with nothing left after reservations from the workspace and the cart', async () => {
    await ctx.db
      .update(filaments)
      .set({ stockGrams: 100, reservedGrams: 100 })
      .where(eq(filaments.id, fx.merahId));
    const catalog = await listCatalog(ctx.db);
    const plaColours = catalog.materials.find((m) => m.code === 'PLA')?.filaments.map((f) => f.slug) ?? [];
    expect(plaColours).toContain('pla-hijau');
    expect(plaColours).not.toContain('pla-merah');
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    expect(await pickFilament(ctx.db, pla?.id ?? '', fx.merahId)).toBeUndefined();
    expect(await pickFilament(ctx.db, pla?.id ?? '', fx.hijauId)).toEqual({ id: fx.hijauId });
  });

  it('holds checkout when a colour already in the cart sells out meanwhile', async () => {
    await ctx.db
      .update(filaments)
      .set({ stockGrams: 1000, reservedGrams: 0 })
      .where(eq(filaments.id, fx.merahId));
    const { model, slice } = await fx.createUnpaidOrder();
    await ctx.db.insert(carts).values({ userId: CUSTOMER }).onConflictDoNothing({ target: carts.userId });
    const [cart] = await ctx.db.select().from(carts).where(eq(carts.userId, CUSTOMER));
    if (!cart) throw new Error('cart');
    await ctx.db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    const [line] = await ctx.db
      .insert(cartItems)
      .values({
        cartId: cart.id,
        itemType: 'UPLOAD_PRINT',
        modelFileId: model.id,
        sliceResultId: slice.id,
        filamentId: fx.hijauId,
        slotFilamentIds: [fx.hijauId, fx.merahId],
        presetId: slice.presetId,
        quoteExpiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning();
    const before = await getCartSnapshot(ctx.db, CUSTOMER);
    expect(before.items.find((i) => i.id === line?.id)?.colourUnavailable).toBe(false);
    expect(before.checkoutBlockedReasons).not.toContain('colour_unavailable');

    // Another customer's paid order takes the rest of Merah.
    await ctx.db
      .update(filaments)
      .set({ stockGrams: 100, reservedGrams: 100 })
      .where(eq(filaments.id, fx.merahId));
    const after = await getCartSnapshot(ctx.db, CUSTOMER);
    expect(after.items.find((i) => i.id === line?.id)?.colourUnavailable).toBe(true);
    expect(after.checkoutBlockedReasons).toContain('colour_unavailable');
    await ctx.db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  });

  it('saves pricing as a new version and keeps the history', async () => {
    const before = await latestPricingConfig(ctx.db);
    const next = {
      wasteAndRiskPct: 0.12,
      paymentFeeReservePct: 0.02,
      machineRatePerHourIdr: 16_000,
      postProcessingPerUnitIdr: before.postProcessingPerUnitIdr,
      setupFeePerLineIdr: before.setupFeePerLineIdr,
      minLinePriceIdr: 20_000,
      roundingStepIdr: 500,
      quoteValidityDays: 7,
      packagingWeightG: 120,
      packagingPaddingMm: 20,
      isConfigured: true,
    };
    await expect(
      createPricingVersion(ctx.db, OWNER, { ...next, wasteAndRiskPct: 1.5 }),
    ).rejects.toMatchObject({
      code: 'invalid_request',
    });
    await createPricingVersion(ctx.db, OWNER, next);
    const current = await latestPricingConfig(ctx.db);
    expect(current).toMatchObject({ ...next, createdBy: OWNER });
    expect(current.id).not.toBe(before.id);
    const { history } = await listPricing(ctx.db);
    expect(history.map((h) => h.id).slice(0, 2)).toEqual([current.id, before.id]);
  });

  it('normalises the soft-launch allowlist and validates operating days', async () => {
    await expect(
      updateShopSettings(ctx.db, OWNER, { checkoutAllowlist: ['bukan-email'] }),
    ).rejects.toMatchObject({ code: 'email_invalid' });
    await expect(updateShopSettings(ctx.db, OWNER, { holidays: ['2026-02-30'] })).rejects.toMatchObject({
      code: 'invalid_request',
    });
    await updateShopSettings(ctx.db, OWNER, {
      softLaunch: true,
      checkoutAllowlist: [' Saf@Taktils.com ', 'saf@taktils.com', 'teman@example.test'],
      printHoursPerDay: 14,
      workDays: [6, 1, 2, 2],
      holidays: ['2026-12-25'],
      dailyOrderCap: 8,
    });
    const settings = await getShopSettings(ctx.db);
    expect(settings).toMatchObject({
      softLaunch: true,
      checkoutAllowlist: ['saf@taktils.com', 'teman@example.test'],
      printHoursPerDay: 14,
      workDays: [1, 2, 6],
      holidays: ['2026-12-25'],
      dailyOrderCap: 8,
    });
    await updateShopSettings(ctx.db, OWNER, { dailyOrderCap: null });
    const [row] = await ctx.db.select().from(shopSettings).where(eq(shopSettings.id, 1));
    expect(row?.dailyOrderCap).toBeNull();
    expect(row?.printHoursPerDay).toBe(14);
  });
});
