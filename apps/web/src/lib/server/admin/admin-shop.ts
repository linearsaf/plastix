import { availableGrams, isStockCritical } from '@taktils/core';
import {
  type Database,
  filaments,
  materials,
  pricingConfigs,
  printerNozzles,
  printers,
  shopSettings,
  user,
} from '@taktils/db';
import { asc, desc, eq, getTableColumns, like, sql } from 'drizzle-orm';
import { z } from 'zod';
import { revalidateCatalog } from '../library.ts';
import { latestPricingConfig } from '../price.ts';
import { audit } from './audit.ts';

export class ShopError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 422) {
    super(code);
    this.name = 'ShopError';
    this.code = code;
    this.status = status;
  }
}

/** The nozzle every customer preset prints with (PRD §5); switching it off would stop all quotes. */
const CUSTOMER_NOZZLE_MM = 0.4;

const parse = <T extends z.ZodType>(schema: T, input: unknown): z.output<T> => {
  const result = schema.safeParse(input);
  if (!result.success) throw new ShopError('invalid_request');
  return result.data;
};

// ── Printers ────────────────────────────────────────────────────────────────

export async function listPrinters(db: Database) {
  const [rows, nozzles] = await Promise.all([
    db.select().from(printers).orderBy(asc(printers.createdAt)),
    db.select().from(printerNozzles).orderBy(asc(printerNozzles.diameterMm)),
  ]);
  return rows.map((p) => ({ ...p, nozzles: nozzles.filter((n) => n.printerId === p.id) }));
}

export const printerPatchSchema = z.object({
  status: z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE']).optional(),
  name: z.string().trim().min(1).max(80).optional(),
});

/** Status only: the time correction factor is applied from the calibration report (M9-Q6). */
export async function updatePrinter(
  db: Database,
  actorId: string,
  printerId: string,
  input: z.input<typeof printerPatchSchema>,
) {
  const patch = parse(printerPatchSchema, input);
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(printers)
      .set(patch)
      .where(eq(printers.id, printerId))
      .returning({ id: printers.id });
    if (!row) throw new ShopError('not_found', 404);
    await audit(tx, {
      actorId,
      action: 'printer.update',
      entityType: 'printer',
      entityId: printerId,
      payload: patch,
    });
  });
}

export async function setNozzleActive(db: Database, actorId: string, nozzleId: string, isActive: boolean) {
  await db.transaction(async (tx) => {
    const [nozzle] = await tx
      .select()
      .from(printerNozzles)
      .where(eq(printerNozzles.id, nozzleId))
      .for('update');
    if (!nozzle) throw new ShopError('not_found', 404);
    if (!isActive && nozzle.diameterMm === CUSTOMER_NOZZLE_MM)
      throw new ShopError('customer_nozzle_required', 409);
    await tx.update(printerNozzles).set({ isActive }).where(eq(printerNozzles.id, nozzleId));
    await audit(tx, {
      actorId,
      action: 'nozzle.update',
      entityType: 'printer',
      entityId: nozzle.printerId,
      payload: { nozzleMm: nozzle.diameterMm, isActive },
    });
  });
}

// ── Materials, colours and stock ────────────────────────────────────────────

export async function listMaterials(db: Database) {
  const [mats, fils] = await Promise.all([
    db.select().from(materials).orderBy(asc(materials.sortOrder), asc(materials.code)),
    db.select().from(filaments).orderBy(asc(filaments.createdAt), asc(filaments.id)),
  ]);
  return mats.map((m) => ({
    ...m,
    filaments: fils
      .filter((f) => f.materialId === m.id)
      .map((f) => ({ ...f, availableGrams: availableGrams(f), critical: isStockCritical(f) })),
  }));
}

export type MaterialList = Awaited<ReturnType<typeof listMaterials>>;

const HEX = /^#[0-9a-fA-F]{6}$/;

const filamentFields = {
  brand: z.string().trim().min(1).max(60),
  colorName: z.string().trim().min(1).max(60),
  colorHex: z.string().trim(),
  finish: z.enum(['matte', 'silk', 'metallic']),
  translucent: z.boolean(),
  pricePerKgIdr: z.number().int().min(1).max(10_000_000),
  densityGCm3: z.number().min(0.5).max(3),
  minThresholdGrams: z.number().int().min(0).max(100_000),
  isActive: z.boolean(),
};

export const createFilamentSchema = z.object({
  materialId: z.uuid(),
  ...filamentFields,
  translucent: filamentFields.translucent.default(false),
  isActive: filamentFields.isActive.default(true),
});
export const updateFilamentSchema = z.object(filamentFields).partial();

const checkHex = (hex: string | undefined) => {
  if (hex !== undefined && !HEX.test(hex)) throw new ShopError('color_invalid');
  return hex?.toLowerCase();
};

const slugPart = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '-');

/** New colours start at 0 g, so customers only see them once a spool is booked in. */
export async function createFilament(
  db: Database,
  actorId: string,
  input: z.input<typeof createFilamentSchema>,
) {
  const colorHex = checkHex(typeof input.colorHex === 'string' ? input.colorHex.trim() : undefined);
  const data = parse(createFilamentSchema, input);
  const created = await db.transaction(async (tx) => {
    const [material] = await tx.select().from(materials).where(eq(materials.id, data.materialId));
    if (!material) throw new ShopError('not_found', 404);
    const base = `${material.code.toLowerCase()}-${slugPart(data.colorName)}`;
    const taken = new Set(
      (
        await tx
          .select({ slug: filaments.slug })
          .from(filaments)
          .where(like(filaments.slug, `${base}%`))
      ).map((r) => r.slug),
    );
    let slug = base;
    for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
    const [row] = await tx
      .insert(filaments)
      .values({ ...data, colorHex: colorHex ?? data.colorHex, slug, stockGrams: 0, reservedGrams: 0 })
      .returning();
    if (!row) throw new Error('filament insert failed');
    await audit(tx, {
      actorId,
      action: 'filament.create',
      entityType: 'filament',
      entityId: row.id,
      payload: { slug, materialCode: material.code },
    });
    return row;
  });
  revalidateCatalog();
  return created;
}

export async function updateFilament(
  db: Database,
  actorId: string,
  filamentId: string,
  input: z.input<typeof updateFilamentSchema>,
) {
  const colorHex = checkHex(typeof input.colorHex === 'string' ? input.colorHex.trim() : undefined);
  const data = parse(updateFilamentSchema, input);
  const patch = colorHex ? { ...data, colorHex } : data;
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(filaments)
      .set(patch)
      .where(eq(filaments.id, filamentId))
      .returning({ id: filaments.id });
    if (!row) throw new ShopError('not_found', 404);
    await audit(tx, {
      actorId,
      action: 'filament.update',
      entityType: 'filament',
      entityId: filamentId,
      payload: patch,
    });
  });
  revalidateCatalog();
}

export const materialPatchSchema = z.object({ isActive: z.boolean() });

export async function updateMaterial(
  db: Database,
  actorId: string,
  materialId: string,
  input: z.input<typeof materialPatchSchema>,
) {
  const patch = parse(materialPatchSchema, input);
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(materials)
      .set(patch)
      .where(eq(materials.id, materialId))
      .returning({ id: materials.id });
    if (!row) throw new ShopError('not_found', 404);
    await audit(tx, {
      actorId,
      action: 'material.update',
      entityType: 'material',
      entityId: materialId,
      payload: patch,
    });
  });
  revalidateCatalog();
}

export const stockSchema = z.object({
  deltaGrams: z.number().int().min(-100_000).max(100_000),
  reason: z.string().max(300),
});

/** A spool booked in (+), a correction after weighing (−); production deducts on its own. */
export async function adjustStock(
  db: Database,
  actorId: string,
  filamentId: string,
  input: z.input<typeof stockSchema>,
): Promise<number> {
  const data = parse(stockSchema, input);
  const reason = data.reason.trim();
  if (reason === '') throw new ShopError('reason_required');
  if (data.deltaGrams === 0) throw new ShopError('invalid_request');
  const stock = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ stockGrams: filaments.stockGrams })
      .from(filaments)
      .where(eq(filaments.id, filamentId))
      .for('update');
    if (!row) throw new ShopError('not_found', 404);
    const next = row.stockGrams + data.deltaGrams;
    if (next < 0) throw new ShopError('stock_negative');
    await tx.update(filaments).set({ stockGrams: next }).where(eq(filaments.id, filamentId));
    await audit(tx, {
      actorId,
      action: 'stock.adjust',
      entityType: 'filament',
      entityId: filamentId,
      payload: { deltaGrams: data.deltaGrams, reason, stockGrams: next },
    });
    return next;
  });
  revalidateCatalog();
  return stock;
}

// ── Pricing (versioned, PRD §6) ─────────────────────────────────────────────

const pct = z.number().min(0).max(1);
const idr = z.number().int().min(0).max(100_000_000);

export const pricingSchema = z.object({
  wasteAndRiskPct: pct,
  paymentFeeReservePct: pct,
  machineRatePerHourIdr: idr,
  postProcessingPerUnitIdr: idr,
  setupFeePerLineIdr: idr,
  minLinePriceIdr: idr,
  roundingStepIdr: z.number().int().min(1).max(100_000),
  quoteValidityDays: z.number().int().min(1).max(60),
  packagingWeightG: z.number().int().min(0).max(10_000),
  packagingPaddingMm: z.number().int().min(0).max(200),
  isConfigured: z.boolean(),
});

export async function listPricing(db: Database) {
  const [current, history] = await Promise.all([
    latestPricingConfig(db),
    db
      .select({ ...getTableColumns(pricingConfigs), createdByName: user.name })
      .from(pricingConfigs)
      .leftJoin(user, eq(user.id, pricingConfigs.createdBy))
      .orderBy(desc(pricingConfigs.effectiveFrom), desc(pricingConfigs.id))
      .limit(20),
  ]);
  return { current, history };
}

/** Never edits a revision in place: quotes and orders keep pointing at the numbers they used. */
export async function createPricingVersion(
  db: Database,
  actorId: string,
  input: z.input<typeof pricingSchema>,
) {
  const data = parse(pricingSchema, input);
  const row = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(pricingConfigs)
      .values({ ...data, createdBy: actorId, effectiveFrom: sql`now()` })
      .returning();
    if (!inserted) throw new Error('pricing insert failed');
    await audit(tx, {
      actorId,
      action: 'pricing.version',
      entityType: 'pricing',
      entityId: inserted.id,
      payload: data,
    });
    return inserted;
  });
  revalidateCatalog();
  return row;
}

// ── Shop settings (ETA capacity, soft launch) ───────────────────────────────

const isoDate = z.string().refine((s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
});

export const settingsSchema = z
  .object({
    printHoursPerDay: z.number().min(1).max(24),
    workDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    holidays: z.array(isoDate).max(366),
    dailyOrderCap: z.number().int().min(1).max(1000).nullable(),
    softLaunch: z.boolean(),
    checkoutAllowlist: z.array(z.string()).max(500),
  })
  .partial();

export async function getShopSettings(db: Database) {
  await db.insert(shopSettings).values({ id: 1 }).onConflictDoNothing({ target: shopSettings.id });
  const [row] = await db.select().from(shopSettings).where(eq(shopSettings.id, 1));
  if (!row) throw new Error('shop_settings row missing');
  return row;
}

const EMAIL = z.email();

export async function updateShopSettings(
  db: Database,
  actorId: string,
  input: z.input<typeof settingsSchema>,
) {
  const data = parse(settingsSchema, input);
  const patch: Partial<typeof shopSettings.$inferInsert> = { ...data };
  if (data.checkoutAllowlist) {
    const emails = [
      ...new Set(data.checkoutAllowlist.map((e) => e.trim().toLowerCase()).filter((e) => e !== '')),
    ];
    if (emails.some((e) => !EMAIL.safeParse(e).success)) throw new ShopError('email_invalid');
    patch.checkoutAllowlist = emails;
  }
  if (data.workDays) patch.workDays = [...new Set(data.workDays)].sort((a, b) => a - b);
  if (data.holidays) patch.holidays = [...new Set(data.holidays)].sort();
  await getShopSettings(db);
  await db.transaction(async (tx) => {
    await tx.update(shopSettings).set(patch).where(eq(shopSettings.id, 1));
    await audit(tx, {
      actorId,
      action: 'settings.update',
      entityType: 'settings',
      entityId: '1',
      // Allowlist emails are customer data: log how many, not who.
      payload: {
        ...patch,
        ...(patch.checkoutAllowlist ? { checkoutAllowlist: patch.checkoutAllowlist.length } : {}),
      },
    });
  });
}
