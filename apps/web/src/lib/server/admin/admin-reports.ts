import {
  availableGrams,
  type CompletedJob,
  calibrationReport,
  FUNNEL_STAGES,
  type FunnelStage,
  funnelReport,
  isStockCritical,
  toCalibrationRuns,
} from '@plastix/core';
import {
  type Database,
  filaments,
  funnelEvents,
  materials,
  orderItems,
  orders,
  printers,
  productionJobs,
  refunds,
  shipments,
} from '@plastix/db';
import { and, count, countDistinct, eq, gte, inArray, isNotNull, lt } from 'drizzle-orm';
import { pendingReviewCount } from './admin-reviews.ts';
import { audit } from './audit.ts';
import { eachDay, jakartaDay, type ReportRange } from './report-range.ts';

export class ReportError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 422) {
    super(code);
    this.name = 'ReportError';
    this.code = code;
    this.status = status;
  }
}

const inRange = (column: Parameters<typeof gte>[0], range: ReportRange) =>
  and(gte(column, range.start), lt(column, range.end));

const materialOf = (snapshot: unknown): string => {
  const code = (snapshot as { materialCode?: unknown } | null)?.materialCode;
  return typeof code === 'string' && code !== '' ? code : '—';
};

/** Paid orders in the range (by payment time), refunds by transfer date, lines by type and material. */
export async function salesReport(db: Database, range: ReportRange) {
  const [paid, refundRows] = await Promise.all([
    db
      .select({ id: orders.id, totalIdr: orders.totalIdr, paidAt: orders.paidAt })
      .from(orders)
      .where(and(isNotNull(orders.paidAt), inRange(orders.paidAt, range))),
    db.select({ amountIdr: refunds.amountIdr }).from(refunds).where(inRange(refunds.refundedAt, range)),
  ]);
  const lines =
    paid.length > 0
      ? await db
          .select({
            itemType: orderItems.itemType,
            quantity: orderItems.quantity,
            lineIdr: orderItems.lockedLineTotalIdr,
            snapshot: orderItems.pricingSnapshotJson,
          })
          .from(orderItems)
          .where(
            inArray(
              orderItems.orderId,
              paid.map((o) => o.id),
            ),
          )
      : [];

  const revenueIdr = paid.reduce((s, o) => s + o.totalIdr, 0);
  const refundsIdr = refundRows.reduce((s, r) => s + r.amountIdr, 0);

  const perDay = new Map(eachDay(range.from, range.to).map((day) => [day, { revenueIdr: 0, orders: 0 }]));
  for (const o of paid) {
    if (!o.paidAt) continue;
    const bucket = perDay.get(jakartaDay(o.paidAt));
    if (bucket) {
      bucket.revenueIdr += o.totalIdr;
      bucket.orders += 1;
    }
  }

  const group = <K extends string>(key: (l: (typeof lines)[number]) => K) => {
    const out = new Map<K, { revenueIdr: number; units: number }>();
    for (const l of lines) {
      const k = key(l);
      const g = out.get(k) ?? { revenueIdr: 0, units: 0 };
      g.revenueIdr += l.lineIdr;
      g.units += l.quantity;
      out.set(k, g);
    }
    return [...out].sort((a, b) => b[1].revenueIdr - a[1].revenueIdr);
  };

  return {
    revenueIdr,
    orders: paid.length,
    aovIdr: paid.length > 0 ? Math.round(revenueIdr / paid.length) : 0,
    refundsIdr,
    netIdr: revenueIdr - refundsIdr,
    byDay: [...perDay].map(([day, v]) => ({ day, ...v })),
    byItemType: group((l) => l.itemType).map(([itemType, v]) => ({ itemType, ...v })),
    byMaterial: group((l) => materialOf(l.snapshot)).map(([materialCode, v]) => ({ materialCode, ...v })),
  };
}

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
};

/** Shop-floor numbers: prints finished or failed in the range, and payment → J&T hand-over time. */
export async function operationsReport(db: Database, range: ReportRange) {
  const [jobs, shipped] = await Promise.all([
    db
      .select({ status: productionJobs.status, actualTimeSeconds: productionJobs.actualTimeSeconds })
      .from(productionJobs)
      .where(
        and(
          inArray(productionJobs.status, ['COMPLETED', 'FAILED']),
          inRange(productionJobs.completedAt, range),
        ),
      ),
    db
      .select({ paidAt: orders.paidAt, shippedAt: shipments.shippedAt })
      .from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId))
      .where(and(isNotNull(shipments.shippedAt), inRange(shipments.shippedAt, range))),
  ]);
  const completed = jobs.filter((j) => j.status === 'COMPLETED');
  const failed = jobs.length - completed.length;
  const leadHours = shipped
    .filter((s) => s.paidAt && s.shippedAt)
    .map((s) => ((s.shippedAt as Date).getTime() - (s.paidAt as Date).getTime()) / 3_600_000);
  return {
    completedJobs: completed.length,
    failedJobs: failed,
    failureRatePct: jobs.length > 0 ? (failed / jobs.length) * 100 : null,
    printHours: completed.reduce((s, j) => s + (j.actualTimeSeconds ?? 0), 0) / 3600,
    shippedOrders: shipped.length,
    medianLeadTimeHours: median(leadHours),
  };
}

/**
 * PRD §13 accuracy gate over every finished print with measured weight and time (all time, not
 * the range: calibration needs every real print). Fails without enough real data.
 */
export async function calibrationData(db: Database) {
  const [rows, printerRows] = await Promise.all([
    db
      .select({
        job: productionJobs,
        estWeightG: orderItems.estimatedWeightG,
        estSeconds: orderItems.estimatedTimeSeconds,
        presetId: orderItems.presetId,
        materialId: filaments.materialId,
      })
      .from(productionJobs)
      .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
      .leftJoin(filaments, eq(filaments.id, productionJobs.filamentId))
      .where(eq(productionJobs.status, 'COMPLETED')),
    db.select({ id: printers.id, name: printers.name, factor: printers.timeCorrectionFactor }).from(printers),
  ]);
  const jobs: CompletedJob[] = rows.map((r) => ({
    completedAt: r.job.completedAt,
    printerId: r.job.printerId,
    nozzleMm: r.job.nozzleDiameterMm,
    materialId: r.materialId ?? 'unknown',
    presetId: r.presetId,
    serverEstWeightG: r.estWeightG,
    serverEstSeconds: r.estSeconds,
    reslicedOnPc: r.job.reslicedOnPc,
    pcEstWeightG: r.job.pcEstWeightG,
    pcEstSeconds: r.job.pcEstTimeSeconds,
    actualWeightG: r.job.actualWeightG,
    actualSeconds: r.job.actualTimeSeconds,
  }));
  const runs = toCalibrationRuns(jobs);
  const report = calibrationReport(runs);
  return {
    report,
    printers: printerRows.map((p) => ({
      printerId: p.id,
      name: p.name,
      currentFactor: p.factor,
      runs: runs.filter((r) => r.printerId === p.id).length,
      suggestedFactor: report.timeFactorByPrinter[p.id] ?? null,
    })),
  };
}

export type CalibrationData = Awaited<ReturnType<typeof calibrationData>>;

/** Owner applies the suggested factor (M9-Q6); quotes priced afterwards use it. */
export async function applyTimeFactor(db: Database, actorId: string, printerId: string, factor: number) {
  if (!Number.isFinite(factor) || factor < 0.5 || factor > 2) throw new ReportError('factor_invalid');
  const rounded = Math.round(factor * 10_000) / 10_000;
  await db.transaction(async (tx) => {
    const [printer] = await tx
      .select({ factor: printers.timeCorrectionFactor })
      .from(printers)
      .where(eq(printers.id, printerId))
      .for('update');
    if (!printer) throw new ReportError('not_found', 404);
    await tx.update(printers).set({ timeCorrectionFactor: rounded }).where(eq(printers.id, printerId));
    await audit(tx, {
      actorId,
      action: 'printer.time_factor',
      entityType: 'printer',
      entityId: printerId,
      payload: { from: printer.factor, to: rounded },
    });
  });
}

/** Distinct sessions per stage in the range (counts per stage, not a cohort; M9-Q7). */
export async function funnelData(db: Database, range: ReportRange) {
  const rows = await db
    .select({ event: funnelEvents.event, sessions: countDistinct(funnelEvents.sessionId) })
    .from(funnelEvents)
    .where(inRange(funnelEvents.occurredAt, range))
    .groupBy(funnelEvents.event);
  return funnelReport(
    rows
      .filter((r): r is { event: FunnelStage; sessions: number } =>
        (FUNNEL_STAGES as readonly string[]).includes(r.event),
      )
      .map((r) => ({ stage: r.event, sessions: Number(r.sessions) })),
  );
}

/** Open statuses shown on /admin, in pipeline order. */
const OPEN_STATUSES = ['awaiting_payment', 'paid', 'queued', 'printing', 'qc', 'packed', 'shipped'] as const;

/** The /admin overview (PRD §9): open orders, waiting reviews, printers and low stock. */
export async function overviewData(db: Database) {
  const [statusRows, reviews, printerRows, filamentRows] = await Promise.all([
    db
      .select({ status: orders.status, n: count() })
      .from(orders)
      .where(inArray(orders.status, [...OPEN_STATUSES]))
      .groupBy(orders.status),
    pendingReviewCount(db),
    db.select({ id: printers.id, name: printers.name, status: printers.status }).from(printers),
    db
      .select({
        id: filaments.id,
        colorName: filaments.colorName,
        colorHex: filaments.colorHex,
        materialCode: materials.code,
        stockGrams: filaments.stockGrams,
        reservedGrams: filaments.reservedGrams,
        minThresholdGrams: filaments.minThresholdGrams,
        isActive: filaments.isActive,
      })
      .from(filaments)
      .innerJoin(materials, eq(materials.id, filaments.materialId))
      .where(eq(materials.isActive, true)),
  ]);
  const byStatus = new Map(statusRows.map((r) => [r.status, Number(r.n)]));
  return {
    orders: OPEN_STATUSES.map((status) => ({ status, count: byStatus.get(status) ?? 0 })),
    pendingReviews: reviews,
    printers: printerRows,
    criticalStock: filamentRows
      .filter((f) => isStockCritical(f))
      .map((f) => ({
        id: f.id,
        colorName: f.colorName,
        colorHex: f.colorHex,
        materialCode: f.materialCode,
        availableGrams: availableGrams(f),
      }))
      .sort((a, b) => a.availableGrams - b.availableGrams),
  };
}

export type Overview = Awaited<ReturnType<typeof overviewData>>;
