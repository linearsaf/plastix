import { splitActualWeight } from '@taktils/core';
import {
  type Database,
  filaments,
  materials,
  modelFiles,
  orderItems,
  orders,
  productionJobs,
  qualityPresets,
  sliceResults,
} from '@taktils/db';
import { type AnyColumn, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { audit } from './audit.ts';
import { releaseJobReservation, syncOrderProgress } from './production-sync.ts';

export class ProductionError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 422) {
    super(code);
    this.name = 'ProductionError';
    this.code = code;
    this.status = status;
  }
}

const sqlAdd = (column: AnyColumn, n: number) => sql`${column} + ${n}`;

const slotIdsOf = (snapshot: unknown): string[] => {
  const ids = (snapshot as { slotFilamentIds?: unknown } | null)?.slotFilamentIds;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
};
const materialCodeOf = (snapshot: unknown): string | null => {
  const code = (snapshot as { materialCode?: unknown } | null)?.materialCode;
  return typeof code === 'string' ? code : null;
};

const slugify = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '-')
    .slice(0, 40) || 'model';

/** Plate indexes with a server G-code, in order (multi-object 3MF slices into several plates). */
function gcodeKeys(
  slice: {
    outputStorageKey: string | null;
    partsJson: Array<{ partIndex: number; outputStorageKey: string }>;
  } | null,
): string[] {
  if (!slice) return [];
  if (slice.partsJson.length > 0) {
    // Retention blanks the keys of purged G-code; an empty key is "no file", not a download.
    return [...slice.partsJson]
      .sort((a, b) => a.partIndex - b.partIndex)
      .map((p) => p.outputStorageKey)
      .filter((key) => key !== '');
  }
  return slice.outputStorageKey ? [slice.outputStorageKey] : [];
}

const ACTIVE = ['QUEUED', 'PRINTING'] as const;

/**
 * The shop-floor queue (PRD §9): printing jobs first, then queued jobs grouped by
 * nozzle × material × filament(s) so one spool setup serves several jobs, earliest due first.
 */
export async function listProductionQueue(db: Database) {
  const rows = await db
    .select({
      job: productionJobs,
      item: orderItems,
      orderNumber: orders.orderNumber,
      orderStatus: orders.status,
      presetName: qualityPresets.name,
      sliceMaterialCode: materials.code,
      slice: { outputStorageKey: sliceResults.outputStorageKey, partsJson: sliceResults.partsJson },
      gcodePurgedAt: sliceResults.gcodePurgedAt,
      modelFileId: modelFiles.id,
    })
    .from(productionJobs)
    .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .leftJoin(qualityPresets, eq(qualityPresets.id, orderItems.presetId))
    .leftJoin(sliceResults, eq(sliceResults.id, productionJobs.sliceResultId))
    .leftJoin(materials, eq(materials.id, sliceResults.materialId))
    .leftJoin(modelFiles, eq(modelFiles.id, orderItems.modelFileId))
    .where(inArray(productionJobs.status, [...ACTIVE]))
    .orderBy(asc(productionJobs.priorityDueAt), asc(productionJobs.createdAt));

  const filamentIds = new Set<string>();
  for (const r of rows) {
    for (const id of slotIdsOf(r.item.pricingSnapshotJson)) filamentIds.add(id);
    if (r.job.filamentId) filamentIds.add(r.job.filamentId);
  }
  const fils =
    filamentIds.size > 0
      ? await db
          .select({ id: filaments.id, colorName: filaments.colorName, colorHex: filaments.colorHex })
          .from(filaments)
          .where(inArray(filaments.id, [...filamentIds]))
      : [];
  const byId = new Map(fils.map((f) => [f.id, f]));

  const jobs = rows.map((r) => {
    const slotIds = slotIdsOf(r.item.pricingSnapshotJson);
    const ids = slotIds.length > 0 ? slotIds : r.job.filamentId ? [r.job.filamentId] : [];
    const slice = r.slice?.partsJson ? r.slice : null;
    return {
      jobId: r.job.id,
      status: r.job.status,
      attemptNumber: r.job.attemptNumber,
      priorityDueAt: r.job.priorityDueAt,
      startedAt: r.job.startedAt,
      orderNumber: r.orderNumber,
      orderStatus: r.orderStatus,
      itemTitle: r.item.title,
      itemType: r.item.itemType,
      quantity: r.item.quantity,
      presetName: r.presetName,
      materialCode: materialCodeOf(r.item.pricingSnapshotJson) ?? r.sliceMaterialCode ?? '—',
      nozzleMm: r.job.nozzleDiameterMm,
      slots: ids.map((id, i) => ({
        slot: i + 1,
        filamentId: id,
        colorName: byId.get(id)?.colorName ?? '—',
        colorHex: byId.get(id)?.colorHex ?? null,
      })),
      estWeightG: r.item.estimatedWeightG,
      estTimeSeconds: r.item.estimatedTimeSeconds,
      reslicedOnPc: r.job.reslicedOnPc,
      pcEstWeightG: r.job.pcEstWeightG,
      pcEstTimeSeconds: r.job.pcEstTimeSeconds,
      notes: r.job.notes,
      gcodeParts: gcodeKeys(slice).map((_, i) => i),
      gcodePurged: r.gcodePurgedAt !== null,
      hasModel: r.modelFileId !== null,
    };
  });

  const groups = new Map<
    string,
    { key: string; nozzleMm: number; materialCode: string; filamentIds: string[]; jobs: typeof jobs }
  >();
  for (const job of jobs) {
    if (job.status !== 'QUEUED') continue;
    const filamentKey = job.slots.map((s) => s.filamentId).join('+');
    const key = `${job.nozzleMm.toFixed(1)}|${job.materialCode}|${filamentKey}`;
    const group = groups.get(key) ?? {
      key,
      nozzleMm: job.nozzleMm,
      materialCode: job.materialCode,
      filamentIds: job.slots.map((s) => s.filamentId),
      jobs: [],
    };
    group.jobs.push(job);
    groups.set(key, group);
  }

  return { printing: jobs.filter((j) => j.status === 'PRINTING'), groups: [...groups.values()] };
}

export type ProductionQueue = Awaited<ReturnType<typeof listProductionQueue>>;
export type QueueJob = ProductionQueue['printing'][number];

/** Storage key + download name for a job file; null when the job or that file does not exist. */
export async function productionFile(
  db: Database,
  jobId: string,
  kind: 'gcode' | 'model',
  part: number,
): Promise<{ key: string; filename: string } | null> {
  const [row] = await db
    .select({
      orderNumber: orders.orderNumber,
      title: orderItems.title,
      gcodeStorageKey: productionJobs.gcodeStorageKey,
      slice: { outputStorageKey: sliceResults.outputStorageKey, partsJson: sliceResults.partsJson },
      modelKey: modelFiles.storageKey,
      modelName: modelFiles.originalFilename,
      modelDeleted: modelFiles.deletedAt,
    })
    .from(productionJobs)
    .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .leftJoin(sliceResults, eq(sliceResults.id, productionJobs.sliceResultId))
    .leftJoin(modelFiles, eq(modelFiles.id, orderItems.modelFileId))
    .where(eq(productionJobs.id, jobId))
    .limit(1);
  if (!row) return null;

  if (kind === 'model') {
    if (!row.modelKey || !row.modelName || row.modelDeleted) return null;
    return { key: row.modelKey, filename: `${row.orderNumber}-${row.modelName}` };
  }
  const keys = row.gcodeStorageKey
    ? [row.gcodeStorageKey]
    : gcodeKeys(row.slice?.partsJson ? row.slice : null);
  const key = keys[part];
  if (!key) return null;
  const plate = keys.length > 1 ? `-plat${part + 1}` : '';
  return { key, filename: `${row.orderNumber}-${slugify(row.title)}${plate}.gcode.3mf` };
}

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

async function lockJob(tx: Tx, jobId: string) {
  const [job] = await tx.select().from(productionJobs).where(eq(productionJobs.id, jobId)).for('update');
  if (!job) throw new ProductionError('not_found', 404);
  const [item] = await tx
    .select({ orderId: orderItems.orderId, orderNumber: orders.orderNumber })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(eq(orderItems.id, job.orderItemId));
  if (!item) throw new ProductionError('not_found', 404);
  return { job, ...item };
}

const grams = z.number().positive().max(10_000);
const seconds = z
  .number()
  .int()
  .positive()
  .max(14 * 24 * 3600);
const note = z.string().trim().max(1000).optional();

export const startSchema = z.object({
  reslicedOnPc: z.boolean().default(false),
  pcEstWeightG: grams.optional(),
  pcEstTimeSeconds: seconds.optional(),
  notes: note,
});

/**
 * "Mulai cetak": Saf already sent the plate to the P1S from Bambu Studio on the PC (M9-Q2).
 * When re-sliced there, its estimate is kept so calibration compares the right numbers.
 */
export async function startJob(
  db: Database,
  actorId: string,
  jobId: string,
  input: z.input<typeof startSchema>,
) {
  const data = startSchema.parse(input);
  if (data.reslicedOnPc && (data.pcEstWeightG === undefined || data.pcEstTimeSeconds === undefined)) {
    throw new ProductionError('pc_estimate_required');
  }
  return db.transaction(async (tx) => {
    const { job, orderId, orderNumber } = await lockJob(tx, jobId);
    if (job.status !== 'QUEUED') throw new ProductionError('job_not_queued', 409);
    await tx
      .update(productionJobs)
      .set({
        status: 'PRINTING',
        startedAt: new Date(),
        operatorId: actorId,
        reslicedOnPc: data.reslicedOnPc,
        pcEstWeightG: data.reslicedOnPc ? (data.pcEstWeightG ?? null) : null,
        pcEstTimeSeconds: data.reslicedOnPc ? (data.pcEstTimeSeconds ?? null) : null,
        ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
      })
      .where(eq(productionJobs.id, jobId));
    await audit(tx, {
      actorId,
      action: 'production.start',
      entityType: 'order',
      entityId: orderNumber,
      payload: { jobId, attempt: job.attemptNumber, reslicedOnPc: data.reslicedOnPc },
    });
    return { jobStatus: 'PRINTING' as const, orderStatus: await syncOrderProgress(tx, orderId, actorId) };
  });
}

export const completeSchema = z.object({
  actualWeightG: z.number(),
  actualTimeSeconds: z.number(),
  notes: note,
});

/** Saf weighed the part and read the print time off the printer; stock follows the scale. */
export async function completeJob(
  db: Database,
  actorId: string,
  jobId: string,
  input: z.input<typeof completeSchema>,
) {
  const data = completeSchema.parse(input);
  if (!grams.safeParse(data.actualWeightG).success || !seconds.safeParse(data.actualTimeSeconds).success) {
    throw new ProductionError('actual_invalid');
  }
  return db.transaction(async (tx) => {
    const { job, orderId, orderNumber } = await lockJob(tx, jobId);
    if (job.status !== 'PRINTING') throw new ProductionError('job_not_printing', 409);
    const reserved =
      Object.keys(job.reservedGramsJson).length > 0 ? job.reservedGramsJson : fallbackReserve(job);
    await releaseJobReservation(tx, jobId, splitActualWeight(reserved, data.actualWeightG));
    await tx
      .update(productionJobs)
      .set({
        status: 'COMPLETED',
        completedAt: new Date(),
        actualWeightG: data.actualWeightG,
        actualTimeSeconds: data.actualTimeSeconds,
        operatorId: actorId,
        ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
      })
      .where(eq(productionJobs.id, jobId));
    await audit(tx, {
      actorId,
      action: 'production.complete',
      entityType: 'order',
      entityId: orderNumber,
      payload: { jobId, actualWeightG: data.actualWeightG, actualTimeSeconds: data.actualTimeSeconds },
    });
    return { jobStatus: 'COMPLETED' as const, orderStatus: await syncOrderProgress(tx, orderId, actorId) };
  });
}

/** Jobs paid before reservations existed still deduct from their own filament. */
const fallbackReserve = (job: { filamentId: string | null }) =>
  job.filamentId ? { [job.filamentId]: 1 } : {};

export const failSchema = z.object({
  reason: z.string().max(500),
  wastedWeightG: z.number().min(0).max(10_000).default(0),
  actualTimeSeconds: seconds.optional(),
});

/**
 * "Gagal cetak": goes back to the queue as a new attempt at no extra cost (PRD §8). The wasted
 * filament leaves stock; the new attempt holds the same reservation again.
 */
export async function failJob(
  db: Database,
  actorId: string,
  jobId: string,
  input: z.input<typeof failSchema>,
) {
  const data = failSchema.parse(input);
  const reason = data.reason.trim();
  if (reason === '') throw new ProductionError('reason_required');
  return db.transaction(async (tx) => {
    const { job, orderId, orderNumber } = await lockJob(tx, jobId);
    if (job.status !== 'PRINTING') throw new ProductionError('job_not_printing', 409);
    const reserved = job.reservedGramsJson;
    const basis = Object.keys(reserved).length > 0 ? reserved : fallbackReserve(job);
    await releaseJobReservation(
      tx,
      jobId,
      data.wastedWeightG > 0 ? splitActualWeight(basis, data.wastedWeightG) : {},
    );
    await tx
      .update(productionJobs)
      .set({
        status: 'FAILED',
        completedAt: new Date(),
        failureReason: reason,
        wastedWeightG: data.wastedWeightG,
        actualTimeSeconds: data.actualTimeSeconds ?? null,
        operatorId: actorId,
      })
      .where(eq(productionJobs.id, jobId));

    const [retry] = await tx
      .insert(productionJobs)
      .values({
        orderItemId: job.orderItemId,
        printerId: job.printerId,
        nozzleDiameterMm: job.nozzleDiameterMm,
        filamentId: job.filamentId,
        sliceResultId: job.sliceResultId,
        gcodeStorageKey: job.gcodeStorageKey,
        status: 'QUEUED',
        attemptNumber: job.attemptNumber + 1,
        priorityDueAt: job.priorityDueAt,
        reservedGramsJson: reserved,
      })
      .returning({ id: productionJobs.id });
    for (const [filamentId, g] of Object.entries(reserved)) {
      await tx
        .update(filaments)
        .set({ reservedGrams: sqlAdd(filaments.reservedGrams, g) })
        .where(eq(filaments.id, filamentId));
    }
    await audit(tx, {
      actorId,
      action: 'production.fail',
      entityType: 'order',
      entityId: orderNumber,
      payload: { jobId, attempt: job.attemptNumber, reason, wastedWeightG: data.wastedWeightG },
    });
    return {
      jobStatus: 'FAILED' as const,
      retryJobId: retry?.id ?? null,
      orderStatus: await syncOrderProgress(tx, orderId, actorId),
    };
  });
}
