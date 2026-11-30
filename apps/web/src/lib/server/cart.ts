import { computeLinePrice, isFilamentAvailable } from '@taktils/core';
import {
  assessments,
  cartItems,
  carts,
  catalogItems,
  type Database,
  filaments,
  funnelEvents,
  materials,
  modelFiles,
  printerNozzles,
  printers,
  qualityPresets,
  sliceResults,
} from '@taktils/db';
import { CURATED_PRESLICE } from '@taktils/queue';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { latestPricingConfig, MAX_QUANTITY, pickFilament } from './price.ts';
import { canAccessModel, type UploadSession } from './uploads.ts';

export const CUSTOMER_NOZZLE_MM = 0.4;

export class CartInputError extends Error {}
export class CartNotFoundError extends Error {}

export type CheckoutBlockReason =
  | 'empty'
  | 'needs_review'
  | 'quote_expired'
  | 'rejected'
  | 'colour_unavailable';

export interface CartItemView {
  id: string;
  itemType: 'UPLOAD_PRINT' | 'LIBRARY_PRINT' | 'DIGITAL';
  modelFileId: string;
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
  dimensionsMm: [number, number, number] | null;
  unitPriceIdr: number;
  linePriceIdr: number;
  provisional: boolean;
  needsReview: boolean;
  quoteExpired: boolean;
  /** The reviewer refused to print this upload (M9-Q4); it can only be removed. */
  rejected: boolean;
  rejectionReason: string | null;
  /** Priced by a reviewer instead of the formula; locked as such at checkout. */
  priceOverridden: boolean;
  /**
   * A colour of this line sold out (stock minus paid reservations) after it was added (M9-Q3):
   * checkout waits until the customer picks another colour or removes the line.
   */
  colourUnavailable: boolean;
}

export interface CartSnapshot {
  items: CartItemView[];
  itemCount: number;
  subtotalIdr: number;
  provisional: boolean;
  checkoutBlockedReasons: CheckoutBlockReason[];
}

export const addCartItemSchema = z.object({
  itemType: z.literal('LIBRARY_PRINT').optional(),
  catalogItemId: z.uuid(),
  materialCode: z.string().trim().min(1),
  presetCode: z.string().trim().min(1),
  filamentId: z.uuid().optional(),
  filamentIds: z.array(z.uuid()).min(1).max(4).optional(),
  quantity: z.coerce.number().int().min(1).max(MAX_QUANTITY).default(1),
});

export const addUploadCartItemSchema = z.object({
  itemType: z.literal('UPLOAD_PRINT'),
  modelFileId: z.uuid(),
  sliceResultId: z.uuid().optional(),
  assessmentId: z.uuid().optional(),
  materialCode: z.string().trim().min(1).default('PLA'),
  presetCode: z.string().trim().min(1).default('standar'),
  filamentId: z.uuid().optional(),
  filamentIds: z.array(z.uuid()).min(1).max(4).optional(),
  scaleFactorBp: z.coerce.number().int().min(1000).max(40_000).default(10_000),
  quantity: z.coerce.number().int().min(1).max(MAX_QUANTITY).default(1),
  quoteExpiresAt: z.string().datetime().optional(),
});

export const updateCartItemSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(MAX_QUANTITY),
});

export function sameSlots(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, idx) => v === b[idx]);
}

export async function getCartSnapshot(db: Database, userId: string): Promise<CartSnapshot> {
  const config = await latestPricingConfig(db);
  const provisional = !config.isConfigured;
  const [cart] = await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId)).limit(1);
  if (!cart) {
    return {
      items: [],
      itemCount: 0,
      subtotalIdr: 0,
      provisional,
      checkoutBlockedReasons: ['empty'],
    };
  }

  const rows = await db
    .select({
      id: cartItems.id,
      itemType: cartItems.itemType,
      modelFileId: cartItems.modelFileId,
      catalogItemId: cartItems.catalogItemId,
      slug: catalogItems.slug,
      catalogTitle: catalogItems.title,
      catalogTitleEn: catalogItems.titleEn,
      photosJson: catalogItems.photosJson,
      originalFilename: modelFiles.originalFilename,
      dimXMm: modelFiles.dimXMm,
      dimYMm: modelFiles.dimYMm,
      dimZMm: modelFiles.dimZMm,
      quantity: cartItems.quantity,
      scaleFactor: cartItems.scaleFactor,
      quoteExpiresAt: cartItems.quoteExpiresAt,
      slotFilamentIds: cartItems.slotFilamentIds,
      filamentId: cartItems.filamentId,
      presetCode: qualityPresets.code,
      presetName: qualityPresets.name,
      sliceResultId: cartItems.sliceResultId,
      materialCode: materials.code,
      materialName: materials.name,
      weightG: sliceResults.filamentWeightG,
      slotCount: sliceResults.slotCount,
      slotWeightsJson: sliceResults.slotWeightsJson,
      printTimeSeconds: sliceResults.printTimeSeconds,
      timeCorrectionFactor: printers.timeCorrectionFactor,
      assessmentStatus: assessments.status,
      assessmentMaterialCode: assessments.materialCode,
      assessmentOverridePriceIdr: assessments.overridePriceIdr,
      assessmentOverrideWeightG: assessments.overrideWeightG,
      assessmentOverrideTimeSeconds: assessments.overrideTimeSeconds,
      assessmentOverrideExpiresAt: assessments.overrideExpiresAt,
      assessmentReviewedAt: assessments.reviewedAt,
      assessmentRejectionReason: assessments.rejectionReason,
    })
    .from(cartItems)
    .leftJoin(modelFiles, eq(modelFiles.id, cartItems.modelFileId))
    .leftJoin(catalogItems, eq(catalogItems.id, cartItems.catalogItemId))
    .leftJoin(sliceResults, eq(sliceResults.id, cartItems.sliceResultId))
    .leftJoin(qualityPresets, eq(qualityPresets.id, cartItems.presetId))
    .leftJoin(materials, eq(materials.id, sliceResults.materialId))
    .leftJoin(printers, eq(printers.id, sliceResults.printerId))
    .leftJoin(assessments, eq(assessments.id, cartItems.assessmentId))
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

  const now = Date.now();
  const items: CartItemView[] = [];
  for (const r of rows) {
    // An upload without a slice reached the cart through manual review (PRD §5): its price,
    // estimate and validity come from the reviewer, not the slicer.
    const isReviewItem =
      r.itemType === 'UPLOAD_PRINT' &&
      r.sliceResultId === null &&
      (r.assessmentStatus === 'MANUAL_REVIEW' || r.assessmentStatus === 'REJECT');
    const rejected = isReviewItem && r.assessmentStatus === 'REJECT';
    // A line sent back to review (reviewed_at cleared) keeps its old override price only as the
    // reviewer's suggestion; the customer sees it as awaiting review until it is decided again.
    const awaitingReview = isReviewItem && !rejected && r.assessmentReviewedAt === null;
    const overridePrice = isReviewItem && !awaitingReview ? r.assessmentOverridePriceIdr : null;

    if (
      !isReviewItem &&
      (!r.materialCode || !r.materialName || !r.presetCode || !r.presetName || r.weightG === null)
    ) {
      continue;
    }

    const primaryFilament = r.filamentId ? filamentById.get(r.filamentId) : undefined;
    const scale = Number.isFinite(r.scaleFactor) && r.scaleFactor > 0 ? r.scaleFactor : 1;
    const dimensionsMm: [number, number, number] | null =
      r.dimXMm !== null && r.dimYMm !== null && r.dimZMm !== null
        ? [r.dimXMm * scale, r.dimYMm * scale, r.dimZMm * scale]
        : null;

    let unitPriceIdr = 0;
    let linePriceIdr = 0;
    let needsReview = false;
    let quoteExpired = false;
    let weightG = r.weightG ?? 0;
    let printTimeSeconds = r.printTimeSeconds ?? 0;

    if (rejected) {
      // Nothing to price: the customer can only remove it.
    } else if (isReviewItem && overridePrice === null) {
      needsReview = true;
    } else if (isReviewItem && overridePrice !== null) {
      unitPriceIdr = overridePrice;
      linePriceIdr = overridePrice * r.quantity;
      weightG = r.assessmentOverrideWeightG ?? 0;
      printTimeSeconds = r.assessmentOverrideTimeSeconds ?? 0;
      quoteExpired = r.assessmentOverrideExpiresAt !== null && r.assessmentOverrideExpiresAt.getTime() <= now;
    } else if (r.weightG !== null) {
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
      unitPriceIdr = computeLinePrice(buildLineInput(1), pricingParams);
      linePriceIdr = computeLinePrice(buildLineInput(r.quantity), pricingParams);
    }

    if (
      !isReviewItem &&
      r.itemType === 'UPLOAD_PRINT' &&
      r.quoteExpiresAt &&
      r.quoteExpiresAt.getTime() <= now
    ) {
      quoteExpired = true;
    }

    const materialCode = r.materialCode ?? r.assessmentMaterialCode ?? 'PLA';
    const title = r.catalogTitle ?? r.originalFilename ?? 'Model 3D';

    items.push({
      id: r.id,
      itemType: r.itemType,
      modelFileId: r.modelFileId,
      catalogItemId: r.catalogItemId,
      slug: r.slug ?? null,
      title,
      titleEn: r.catalogTitleEn ?? null,
      thumbnailKey: r.photosJson?.[0] ?? null,
      materialCode,
      materialName: r.materialName ?? materialCode,
      presetCode: r.presetCode ?? 'standar',
      presetName: r.presetName ?? 'Standar',
      filamentId: r.filamentId,
      filamentName: primaryFilament?.colorName ?? null,
      filamentHex: primaryFilament?.colorHex ?? null,
      slotFilamentIds: r.slotFilamentIds,
      quantity: r.quantity,
      weightG,
      printTimeSeconds,
      dimensionsMm,
      unitPriceIdr,
      linePriceIdr,
      provisional,
      needsReview,
      quoteExpired,
      rejected,
      rejectionReason: rejected ? (r.assessmentRejectionReason ?? null) : null,
      priceOverridden: isReviewItem && overridePrice !== null,
      colourUnavailable:
        !rejected &&
        [...new Set([...(r.filamentId ? [r.filamentId] : []), ...r.slotFilamentIds])].some((id) => {
          const f = filamentById.get(id);
          return !f || !isFilamentAvailable(f);
        }),
    });
  }

  const checkoutBlockedReasons: CheckoutBlockReason[] = [];
  if (items.length === 0) {
    checkoutBlockedReasons.push('empty');
  } else {
    if (items.some((i) => i.needsReview)) checkoutBlockedReasons.push('needs_review');
    if (items.some((i) => i.quoteExpired)) checkoutBlockedReasons.push('quote_expired');
    if (items.some((i) => i.rejected)) checkoutBlockedReasons.push('rejected');
    if (items.some((i) => i.colourUnavailable)) checkoutBlockedReasons.push('colour_unavailable');
  }

  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotalIdr: items.reduce((sum, item) => sum + item.linePriceIdr, 0),
    provisional,
    checkoutBlockedReasons,
  };
}

/**
 * "Minta review ulang": the customer asks for a fresh decision on an approved review price that
 * has expired. The old price stays on the assessment as the reviewer's suggestion; the line
 * waits for review again. A line that is already waiting is a no-op.
 */
export async function requestReReview(
  db: Database,
  userId: string,
  cartItemId: string,
  deps: { now?: Date } = {},
): Promise<CartSnapshot> {
  const now = deps.now ?? new Date();
  const [cart] = await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId)).limit(1);
  if (!cart) throw new CartNotFoundError('Item keranjang tidak ditemukan.');
  const [line] = await db
    .select({
      itemType: cartItems.itemType,
      sliceResultId: cartItems.sliceResultId,
      assessmentId: cartItems.assessmentId,
    })
    .from(cartItems)
    .where(and(eq(cartItems.id, cartItemId), eq(cartItems.cartId, cart.id)))
    .limit(1);
  if (!line) throw new CartNotFoundError('Item keranjang tidak ditemukan.');
  if (line.itemType !== 'UPLOAD_PRINT' || line.sliceResultId !== null || line.assessmentId === null) {
    throw new CartInputError('not_expired_review');
  }
  const assessmentId = line.assessmentId;

  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: assessments.status,
        reviewedAt: assessments.reviewedAt,
        overridePriceIdr: assessments.overridePriceIdr,
        overrideExpiresAt: assessments.overrideExpiresAt,
      })
      .from(assessments)
      .where(eq(assessments.id, assessmentId))
      .for('update');
    if (!row || row.status !== 'MANUAL_REVIEW') throw new CartInputError('not_expired_review');
    if (row.reviewedAt === null) return; // already waiting for a decision
    if (
      row.overridePriceIdr === null ||
      row.overrideExpiresAt === null ||
      row.overrideExpiresAt.getTime() > now.getTime()
    ) {
      throw new CartInputError('not_expired_review');
    }
    await tx
      .update(assessments)
      .set({ reviewedAt: null, overrideExpiresAt: null })
      .where(eq(assessments.id, assessmentId));
  });

  return getCartSnapshot(db, userId);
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

export async function addUploadItemToCart(
  db: Database,
  session: UploadSession,
  input: z.output<typeof addUploadCartItemSchema>,
): Promise<CartSnapshot> {
  const [model] = await db.select().from(modelFiles).where(eq(modelFiles.id, input.modelFileId)).limit(1);
  if (!model || !canAccessModel(session, model)) {
    throw new CartNotFoundError('File model tidak ditemukan.');
  }

  let resolvedMaterialId: string | undefined;
  let resolvedPresetId: string | undefined;
  let resolvedSliceId: string | null = null;
  let resolvedAssessmentId: string | null = null;
  let resolvedSlotCount = 1;

  if (input.sliceResultId) {
    const [slice] = await db
      .select({
        id: sliceResults.id,
        materialId: sliceResults.materialId,
        presetId: sliceResults.presetId,
        slotCount: sliceResults.slotCount,
      })
      .from(sliceResults)
      .where(and(eq(sliceResults.id, input.sliceResultId), eq(sliceResults.modelFileId, model.id)))
      .limit(1);
    if (!slice) throw new CartInputError('Hasil slicing tidak ditemukan.');
    resolvedSliceId = slice.id;
    resolvedMaterialId = slice.materialId;
    resolvedPresetId = slice.presetId;
    resolvedSlotCount = slice.slotCount;
  }

  if (input.assessmentId) {
    const [assessment] = await db
      .select({ id: assessments.id, status: assessments.status, materialCode: assessments.materialCode })
      .from(assessments)
      .where(and(eq(assessments.id, input.assessmentId), eq(assessments.modelFileId, model.id)))
      .limit(1);
    if (!assessment) throw new CartInputError('Asesmen model tidak ditemukan.');
    if (!resolvedSliceId && assessment.status !== 'MANUAL_REVIEW') {
      throw new CartInputError('Model ini tidak dapat dimasukkan ke keranjang.');
    }
    resolvedAssessmentId = assessment.id;
  }

  if (!resolvedSliceId && !resolvedAssessmentId) {
    throw new CartInputError('Hasil slicing atau asesmen review wajib disertakan.');
  }

  if (!resolvedMaterialId) {
    const [mat] = await db
      .select({ id: materials.id })
      .from(materials)
      .where(and(eq(materials.code, input.materialCode.toUpperCase()), eq(materials.isActive, true)))
      .limit(1);
    resolvedMaterialId = mat?.id;
  }
  if (!resolvedPresetId) {
    const [preset] = await db
      .select({ id: qualityPresets.id })
      .from(qualityPresets)
      .where(
        and(
          eq(qualityPresets.code, input.presetCode.toLowerCase()),
          eq(qualityPresets.nozzleDiameterMm, CUSTOMER_NOZZLE_MM),
        ),
      )
      .limit(1);
    resolvedPresetId = preset?.id;
  }
  if (!resolvedMaterialId || !resolvedPresetId) {
    throw new CartInputError('Material atau preset cetak tidak valid.');
  }

  const primaryCandidate = input.filamentId ?? input.filamentIds?.[0];
  const resolvedPrimary = await pickFilament(db, resolvedMaterialId, primaryCandidate);
  if (!resolvedPrimary) throw new CartInputError('Warna filamen tidak valid atau habis.');

  let slotFilamentIds: string[] = [];
  if (input.filamentIds && input.filamentIds.length > 0) {
    for (const id of new Set(input.filamentIds)) {
      if (!(await pickFilament(db, resolvedMaterialId, id))) {
        throw new CartInputError('Salah satu filamen slot tidak valid untuk material ini.');
      }
    }
    slotFilamentIds = [...input.filamentIds];
  } else if (resolvedSlotCount > 1) {
    slotFilamentIds = Array.from({ length: resolvedSlotCount }, () => resolvedPrimary.id);
  }

  const config = await latestPricingConfig(db);
  const expiresAt = input.quoteExpiresAt
    ? new Date(input.quoteExpiresAt)
    : new Date(Date.now() + config.quoteValidityDays * 24 * 60 * 60 * 1000);
  const scaleFactor = input.scaleFactorBp / 10_000;

  await db.transaction(async (tx) => {
    await tx.insert(carts).values({ userId: session.user.id }).onConflictDoNothing({ target: carts.userId });
    const [cart] = await tx
      .select({ id: carts.id })
      .from(carts)
      .where(eq(carts.userId, session.user.id))
      .limit(1);
    if (!cart) throw new Error('cart row missing');

    const existingRows = await tx
      .select()
      .from(cartItems)
      .where(
        and(
          eq(cartItems.cartId, cart.id),
          eq(cartItems.itemType, 'UPLOAD_PRINT'),
          eq(cartItems.modelFileId, model.id),
          eq(cartItems.filamentId, resolvedPrimary.id),
          eq(cartItems.presetId, resolvedPresetId),
        ),
      );
    const duplicate = existingRows.find(
      (row) =>
        row.sliceResultId === resolvedSliceId &&
        row.assessmentId === resolvedAssessmentId &&
        Math.round(row.scaleFactor * 10_000) === input.scaleFactorBp &&
        sameSlots(row.slotFilamentIds, slotFilamentIds),
    );
    if (duplicate) {
      await tx
        .update(cartItems)
        .set({
          quantity: Math.min(MAX_QUANTITY, duplicate.quantity + input.quantity),
          quoteExpiresAt: expiresAt,
        })
        .where(eq(cartItems.id, duplicate.id));
    } else {
      await tx.insert(cartItems).values({
        cartId: cart.id,
        itemType: 'UPLOAD_PRINT',
        modelFileId: model.id,
        sliceResultId: resolvedSliceId,
        assessmentId: resolvedAssessmentId,
        filamentId: resolvedPrimary.id,
        slotFilamentIds,
        presetId: resolvedPresetId,
        quantity: input.quantity,
        scaleFactor,
        quoteExpiresAt: expiresAt,
      });
    }

    await tx.insert(funnelEvents).values({
      event: 'cart_added',
      sessionId: session.user.id,
      userId: session.user.id,
      refId: model.id,
    });
  });

  return getCartSnapshot(db, session.user.id);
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
