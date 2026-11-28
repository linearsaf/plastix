import { computeLinePrice } from '@plastix/core';
import {
  cartItems,
  carts,
  catalogItems,
  type Database,
  filaments,
  funnelEvents,
  materials,
  printerNozzles,
  printers,
  qualityPresets,
  sliceResults,
} from '@plastix/db';
import { CURATED_PRESLICE } from '@plastix/queue';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { latestPricingConfig, MAX_QUANTITY, pickFilament } from './price.ts';

export const CUSTOMER_NOZZLE_MM = 0.4;

export class CartInputError extends Error {}
export class CartNotFoundError extends Error {}

export interface CartItemView {
  id: string;
  itemType: 'UPLOAD_PRINT' | 'LIBRARY_PRINT' | 'DIGITAL';
  catalogItemId: string | null;
  slug: string | null;
  title: string;
  titleEn: string | null;
  thumbnailKey: string | null;
  materialCode: string;
  materialName: string;
  presetCode: string;
  presetName: string;
  filamentId: string | null;
  filamentName: string | null;
  filamentHex: string | null;
  slotFilamentIds: string[];
  quantity: number;
  weightG: number;
  printTimeSeconds: number;
  unitPriceIdr: number;
  linePriceIdr: number;
  provisional: boolean;
}

export interface CartSnapshot {
  items: CartItemView[];
  itemCount: number;
  subtotalIdr: number;
  provisional: boolean;
}

export const addCartItemSchema = z.object({
  catalogItemId: z.uuid(),
  materialCode: z.string().trim().min(1),
  presetCode: z.string().trim().min(1),
  filamentId: z.uuid().optional(),
  filamentIds: z.array(z.uuid()).min(1).max(4).optional(),
  quantity: z.coerce.number().int().min(1).max(MAX_QUANTITY).default(1),
});

export const updateCartItemSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(MAX_QUANTITY),
});

function sameSlots(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, idx) => v === b[idx]);
}

export async function getCartSnapshot(db: Database, userId: string): Promise<CartSnapshot> {
  const config = await latestPricingConfig(db);
  const provisional = !config.isConfigured;
  const [cart] = await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId)).limit(1);
  if (!cart) return { items: [], itemCount: 0, subtotalIdr: 0, provisional };

  const rows = await db
    .select({
      id: cartItems.id,
      itemType: cartItems.itemType,
      catalogItemId: cartItems.catalogItemId,
      slug: catalogItems.slug,
      title: catalogItems.title,
      titleEn: catalogItems.titleEn,
      photosJson: catalogItems.photosJson,
      quantity: cartItems.quantity,
      slotFilamentIds: cartItems.slotFilamentIds,
      filamentId: cartItems.filamentId,
      presetCode: qualityPresets.code,
      presetName: qualityPresets.name,
      materialId: sliceResults.materialId,
      materialCode: materials.code,
      materialName: materials.name,
      weightG: sliceResults.filamentWeightG,
      slotCount: sliceResults.slotCount,
      slotWeightsJson: sliceResults.slotWeightsJson,
      printTimeSeconds: sliceResults.printTimeSeconds,
      timeCorrectionFactor: printers.timeCorrectionFactor,
    })
    .from(cartItems)
    .leftJoin(catalogItems, eq(catalogItems.id, cartItems.catalogItemId))
    .leftJoin(sliceResults, eq(sliceResults.id, cartItems.sliceResultId))
    .leftJoin(qualityPresets, eq(qualityPresets.id, cartItems.presetId))
    .leftJoin(materials, eq(materials.id, sliceResults.materialId))
    .leftJoin(printers, eq(printers.id, sliceResults.printerId))
    .where(eq(cartItems.cartId, cart.id))
    .orderBy(asc(cartItems.createdAt), asc(cartItems.id));

  const neededFilamentIds = Array.from(
    new Set(rows.flatMap((r) => [...(r.filamentId ? [r.filamentId] : []), ...r.slotFilamentIds])),
  );
  const filamentRows =
    neededFilamentIds.length > 0
      ? await db.select().from(filaments).where(inArray(filaments.id, neededFilamentIds))
      : [];
  const filamentById = new Map(filamentRows.map((f) => [f.id, f]));

  const items: CartItemView[] = [];
  for (const r of rows) {
    if (!r.materialCode || !r.materialName || !r.presetCode || !r.presetName || r.weightG === null) {
      continue;
    }
    const primaryFilament = r.filamentId ? filamentById.get(r.filamentId) : undefined;
    const basePricePerKg = primaryFilament?.pricePerKgIdr ?? 0;
    const isMulti = (r.slotCount ?? 1) > 1 && (r.slotWeightsJson?.length ?? 0) === (r.slotCount ?? 1);
    const pricingParams = {
      materialPricePerKg: basePricePerKg,
      wasteFactor: config.wasteAndRiskPct,
      machineRatePerHour: config.machineRatePerHourIdr,
      timeCorrectionFactor: r.timeCorrectionFactor ?? 1.0,
      postProcessPerUnit: config.postProcessingPerUnitIdr,
      setupPerLine: config.setupFeePerLineIdr,
      paymentFeeReservePct: config.paymentFeeReservePct,
      minLinePrice: config.minLinePriceIdr,
      roundingStepIdr: config.roundingStepIdr,
    };
    const buildLineInput = (quantity: number) =>
      isMulti
        ? {
            weightGrams: r.weightG ?? 0,
            slots: (r.slotWeightsJson ?? []).map((w, idx) => {
              const slotFid = r.slotFilamentIds[idx] ?? r.filamentId;
              const slotFilament = slotFid ? filamentById.get(slotFid) : undefined;
              return {
                weightGrams: w,
                materialPricePerKg: slotFilament?.pricePerKgIdr ?? basePricePerKg,
              };
            }),
            printSeconds: r.printTimeSeconds ?? 0,
            quantity,
          }
        : {
            weightGrams: r.weightG ?? 0,
            printSeconds: r.printTimeSeconds ?? 0,
            quantity,
          };

    const unitPriceIdr = computeLinePrice(buildLineInput(1), pricingParams);
    const linePriceIdr = computeLinePrice(buildLineInput(r.quantity), pricingParams);

    items.push({
      id: r.id,
      itemType: r.itemType,
      catalogItemId: r.catalogItemId,
      slug: r.slug ?? null,
      title: r.title ?? 'Model 3D',
      titleEn: r.titleEn ?? null,
      thumbnailKey: r.photosJson?.[0] ?? null,
      materialCode: r.materialCode,
      materialName: r.materialName,
      presetCode: r.presetCode,
      presetName: r.presetName,
      filamentId: r.filamentId,
      filamentName: primaryFilament?.colorName ?? null,
      filamentHex: primaryFilament?.colorHex ?? null,
      slotFilamentIds: r.slotFilamentIds,
      quantity: r.quantity,
      weightG: r.weightG,
      printTimeSeconds: r.printTimeSeconds ?? 0,
      unitPriceIdr,
      linePriceIdr,
      provisional,
    });
  }

  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotalIdr: items.reduce((sum, item) => sum + item.linePriceIdr, 0),
    provisional,
  };
}

export async function addLibraryItemToCart(
  db: Database,
  userId: string,
  input: z.output<typeof addCartItemSchema>,
): Promise<CartSnapshot> {
  const materialCode = input.materialCode.toUpperCase();
  const presetCode = input.presetCode.toLowerCase();
  if (!CURATED_PRESLICE.some((c) => c.materialCode === materialCode && c.presetCode === presetCode)) {
    throw new CartInputError('Kombinasi material dan preset tidak termasuk kombinasi dikurasi.');
  }

  const [item] = await db
    .select()
    .from(catalogItems)
    .where(and(eq(catalogItems.id, input.catalogItemId), eq(catalogItems.status, 'PUBLISHED')))
    .limit(1);
  if (!item) throw new CartNotFoundError('Model katalog tidak ditemukan.');

  if (!item.allowedMaterialCodes.includes(materialCode)) {
    throw new CartInputError('Material tidak diizinkan untuk model ini.');
  }

  const [preset] = await db
    .select()
    .from(qualityPresets)
    .where(and(eq(qualityPresets.code, presetCode), eq(qualityPresets.nozzleDiameterMm, CUSTOMER_NOZZLE_MM)))
    .limit(1);
  if (!preset) throw new CartInputError('Preset tidak ditemukan.');
  if (item.allowedPresetIds.length > 0 && !item.allowedPresetIds.includes(preset.id)) {
    throw new CartInputError('Preset tidak diizinkan untuk model ini.');
  }

  const [material] = await db
    .select()
    .from(materials)
    .where(and(eq(materials.code, materialCode), eq(materials.isActive, true)))
    .limit(1);
  if (!material) throw new CartInputError('Material tidak aktif.');

  const [slice] = await db
    .select({
      id: sliceResults.id,
      slotCount: sliceResults.slotCount,
    })
    .from(sliceResults)
    .innerJoin(printerNozzles, eq(printerNozzles.id, sliceResults.nozzleId))
    .innerJoin(printers, eq(printers.id, sliceResults.printerId))
    .where(
      and(
        eq(sliceResults.modelFileId, item.modelFileId),
        eq(sliceResults.materialId, material.id),
        eq(sliceResults.presetId, preset.id),
        eq(printerNozzles.diameterMm, CUSTOMER_NOZZLE_MM),
        eq(sliceResults.scaleFactorBp, 10_000),
        eq(sliceResults.orientationHash, 'auto'),
        eq(printers.status, 'ACTIVE'),
      ),
    )
    .limit(1);
  if (!slice) throw new CartInputError('Hasil pre-slice untuk kombinasi ini belum tersedia.');

  const primaryCandidate = input.filamentId ?? input.filamentIds?.[0];
  const resolvedPrimary = await pickFilament(db, material.id, primaryCandidate);
  if (!resolvedPrimary) throw new CartInputError('Warna filamen tidak valid atau habis.');

  let slotFilamentIds: string[] = [];
  if (input.filamentIds && input.filamentIds.length > 0) {
    for (const id of new Set(input.filamentIds)) {
      if (!(await pickFilament(db, material.id, id))) {
        throw new CartInputError('Salah satu filamen slot tidak valid untuk material ini.');
      }
    }
    slotFilamentIds = [...input.filamentIds];
  } else if (slice.slotCount > 1) {
    slotFilamentIds = Array.from({ length: slice.slotCount }, () => resolvedPrimary.id);
  }

  await db.transaction(async (tx) => {
    await tx.insert(carts).values({ userId }).onConflictDoNothing({ target: carts.userId });
    const [cart] = await tx.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId)).limit(1);
    if (!cart) throw new Error('cart row missing');

    const existingRows = await tx
      .select()
      .from(cartItems)
      .where(
        and(
          eq(cartItems.cartId, cart.id),
          eq(cartItems.itemType, 'LIBRARY_PRINT'),
          eq(cartItems.catalogItemId, item.id),
          eq(cartItems.sliceResultId, slice.id),
          eq(cartItems.filamentId, resolvedPrimary.id),
        ),
      );
    const duplicate = existingRows.find((row) => sameSlots(row.slotFilamentIds, slotFilamentIds));
    if (duplicate) {
      await tx
        .update(cartItems)
        .set({ quantity: Math.min(MAX_QUANTITY, duplicate.quantity + input.quantity) })
        .where(eq(cartItems.id, duplicate.id));
    } else {
      await tx.insert(cartItems).values({
        cartId: cart.id,
        itemType: 'LIBRARY_PRINT',
        modelFileId: item.modelFileId,
        catalogItemId: item.id,
        sliceResultId: slice.id,
        filamentId: resolvedPrimary.id,
        slotFilamentIds,
        presetId: preset.id,
        quantity: input.quantity,
        scaleFactor: 1.0,
      });
    }

    await tx.insert(funnelEvents).values({
      event: 'cart_added',
      sessionId: userId,
      userId,
      refId: item.id,
    });
  });

  return getCartSnapshot(db, userId);
}

export async function updateCartItem(
  db: Database,
  userId: string,
  cartItemId: string,
  quantity: number,
): Promise<CartSnapshot> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    throw new CartInputError('Jumlah harus antara 1 dan 100.');
  }
  const [cart] = await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId)).limit(1);
  if (!cart) throw new CartNotFoundError('Item keranjang tidak ditemukan.');

  const updated = await db
    .update(cartItems)
    .set({ quantity })
    .where(and(eq(cartItems.id, cartItemId), eq(cartItems.cartId, cart.id)))
    .returning({ id: cartItems.id });
  if (updated.length === 0) throw new CartNotFoundError('Item keranjang tidak ditemukan.');

  return getCartSnapshot(db, userId);
}

export async function deleteCartItem(
  db: Database,
  userId: string,
  cartItemId: string,
): Promise<CartSnapshot> {
  const [cart] = await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId)).limit(1);
  if (!cart) throw new CartNotFoundError('Item keranjang tidak ditemukan.');

  const deleted = await db
    .delete(cartItems)
    .where(and(eq(cartItems.id, cartItemId), eq(cartItems.cartId, cart.id)))
    .returning({ id: cartItems.id });
  if (deleted.length === 0) throw new CartNotFoundError('Item keranjang tidak ditemukan.');

  return getCartSnapshot(db, userId);
}
