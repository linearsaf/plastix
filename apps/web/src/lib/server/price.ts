import { computeLinePrice } from '@plastix/core';
import { type Database, filaments, pricingConfigs, printers, sliceResults } from '@plastix/db';
import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';

/** The request names a filament that cannot price this slice (other material, inactive, unknown). */
export class PriceInputError extends Error {}

export const MAX_QUANTITY = 100;

/** The pricing revision in force: the newest one whose `effective_from` has passed (DB clock). */
export async function latestPricingConfig(db: Database) {
  const [config] = await db
    .select()
    .from(pricingConfigs)
    .where(lte(pricingConfigs.effectiveFrom, sql`now()`))
    .orderBy(desc(pricingConfigs.effectiveFrom), desc(pricingConfigs.id))
    .limit(1);
  if (!config) throw new Error('No pricing configuration in force');
  return config;
}

export type PricingConfig = Awaited<ReturnType<typeof latestPricingConfig>>;

/** Active filament of the material: the given one, or the cheapest when no colour is picked yet. */
export async function pickFilament(
  db: Database,
  materialId: string,
  filamentId: string | undefined,
): Promise<{ id: string } | undefined> {
  const where = filamentId
    ? and(eq(filaments.id, filamentId), eq(filaments.materialId, materialId), eq(filaments.isActive, true))
    : and(eq(filaments.materialId, materialId), eq(filaments.isActive, true));
  const [row] = await db
    .select({ id: filaments.id })
    .from(filaments)
    .where(where)
    .orderBy(asc(filaments.pricePerKgIdr), asc(filaments.slug))
    .limit(1);
  return row;
}

/**
 * Line price of a real slice result (PRD §6) with the pricing revision in force. A draft revision
 * (`isConfigured = false`) still prices, but the result is provisional ("Harga sementara").
 */
export async function quotePrice(
  db: Database,
  input: {
    sliceResultId: string;
    filamentId: string;
    filamentIds?: readonly string[] | undefined;
    quantity: number;
    config?: PricingConfig;
  },
): Promise<{ priceIdr: number; provisional: boolean }> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_QUANTITY) {
    throw new PriceInputError('quantity out of range');
  }
  const [slice] = await db
    .select({
      weightG: sliceResults.filamentWeightG,
      slotCount: sliceResults.slotCount,
      slotWeightsJson: sliceResults.slotWeightsJson,
      printTimeSeconds: sliceResults.printTimeSeconds,
      materialId: sliceResults.materialId,
      timeCorrectionFactor: printers.timeCorrectionFactor,
    })
    .from(sliceResults)
    .innerJoin(printers, eq(printers.id, sliceResults.printerId))
    .where(eq(sliceResults.id, input.sliceResultId));
  if (!slice) throw new Error(`slice_results ${input.sliceResultId} not found`);
  const requestedIds =
    input.filamentIds && input.filamentIds.length > 0 ? input.filamentIds : [input.filamentId];
  const uniqueIds = Array.from(new Set(requestedIds));
  const filamentRows = await db
    .select({ id: filaments.id, pricePerKgIdr: filaments.pricePerKgIdr })
    .from(filaments)
    .where(
      and(
        inArray(filaments.id, uniqueIds),
        eq(filaments.materialId, slice.materialId),
        eq(filaments.isActive, true),
      ),
    );
  const priceById = new Map(filamentRows.map((row) => [row.id, row.pricePerKgIdr]));
  if (uniqueIds.some((id) => !priceById.has(id))) {
    throw new PriceInputError('filament does not match the slice material');
  }

  const config = input.config ?? (await latestPricingConfig(db));
  const fallbackId = requestedIds[0] ?? input.filamentId;
  const fallbackPrice = priceById.get(fallbackId);
  if (fallbackPrice === undefined) {
    throw new PriceInputError('filament does not match the slice material');
  }
  const isMultiSlot = slice.slotCount > 1 && slice.slotWeightsJson.length === slice.slotCount;
  const priceIdr = computeLinePrice(
    isMultiSlot
      ? {
          weightGrams: slice.weightG,
          slots: slice.slotWeightsJson.map((weightGrams, index) => {
            const slotFilamentId = input.filamentIds?.[index] ?? fallbackId;
            return {
              weightGrams,
              materialPricePerKg: priceById.get(slotFilamentId) ?? fallbackPrice,
            };
          }),
          printSeconds: slice.printTimeSeconds,
          quantity: input.quantity,
        }
      : { weightGrams: slice.weightG, printSeconds: slice.printTimeSeconds, quantity: input.quantity },
    {
      materialPricePerKg: fallbackPrice,
      wasteFactor: config.wasteAndRiskPct,
      machineRatePerHour: config.machineRatePerHourIdr,
      timeCorrectionFactor: slice.timeCorrectionFactor,
      postProcessPerUnit: config.postProcessingPerUnitIdr,
      setupPerLine: config.setupFeePerLineIdr,
      paymentFeeReservePct: config.paymentFeeReservePct,
      minLinePrice: config.minLinePriceIdr,
      roundingStepIdr: config.roundingStepIdr,
    },
  );
  return { priceIdr, provisional: !config.isConfigured };
}
