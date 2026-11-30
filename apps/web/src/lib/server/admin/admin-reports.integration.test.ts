// @vitest-environment node
import {
  auditLogs,
  filaments,
  funnelEvents,
  orderItems,
  orders,
  printers,
  productionJobs,
  shipments,
} from '@taktils/db';
import { dockerAvailable, startMigratedDb } from '@taktils/db/testing';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { recordRefund } from './admin-orders.ts';
import { completeJob, failJob, startJob } from './admin-production.ts';
import {
  applyTimeFactor,
  calibrationData,
  funnelData,
  operationsReport,
  overviewData,
  salesReport,
} from './admin-reports.ts';
import { resolveRange } from './report-range.ts';
import { adminFixtures, OWNER, STAFF } from './test-fixtures.ts';

describe.skipIf(!dockerAvailable)('reports (M9 Task 8)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let fx: Awaited<ReturnType<typeof adminFixtures>>;
  const now = new Date();
  const range = () => resolveRange({}, now);

  beforeAll(async () => {
    ctx = await startMigratedDb();
    fx = await adminFixtures(ctx.db);
  }, 180_000);

  afterAll(async () => ctx?.stop());

  const jobsOf = async (orderId: string) =>
    (
      await ctx.db
        .select({ job: productionJobs, type: orderItems.itemType })
        .from(productionJobs)
        .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
        .where(eq(orderItems.orderId, orderId))
    ).map((r) => ({ ...r.job, type: r.type }));

  it('sums paid sales, refunds and lines per item type and per Jakarta day', async () => {
    const a = await fx.createPaidOrder();
    const b = await fx.createPaidOrder();
    await fx.createUnpaidOrder();
    // An order paid long before the range stays out.
    const old = await fx.createPaidOrder();
    await ctx.db
      .update(orders)
      .set({ paidAt: new Date('2025-01-01T03:00:00Z') })
      .where(eq(orders.id, old.order.id));
    await recordRefund(
      ctx.db,
      OWNER,
      a.order.orderNumber,
      { amountIdr: 40_000, reason: 'Kompensasi', transferDate: range().to },
      { mailer: null, appUrl: 'http://x', now },
    );

    const sales = await salesReport(ctx.db, range());
    expect(sales).toMatchObject({
      revenueIdr: 200_000,
      orders: 2,
      aovIdr: 100_000,
      refundsIdr: 40_000,
      netIdr: 160_000,
    });
    expect(sales.byDay).toHaveLength(30);
    expect(sales.byDay.at(-1)).toEqual({ day: range().to, revenueIdr: 200_000, orders: 2 });
    expect(sales.byItemType).toEqual(
      expect.arrayContaining([
        { itemType: 'UPLOAD_PRINT', revenueIdr: 120_000, units: 4 },
        { itemType: 'LIBRARY_PRINT', revenueIdr: 60_000, units: 2 },
      ]),
    );
    expect(sales.byMaterial).toEqual([{ materialCode: 'PLA', revenueIdr: 180_000, units: 6 }]);
    expect(b.order.id).toBeTruthy();
  });

  it('reports finished and failed prints and the lead time from payment to shipping', async () => {
    const { order } = await fx.createPaidOrder();
    const jobs = await jobsOf(order.id);
    const upload = jobs.find((j) => j.type === 'UPLOAD_PRINT');
    const library = jobs.find((j) => j.type === 'LIBRARY_PRINT');
    if (!upload || !library) throw new Error('jobs');
    await startJob(ctx.db, STAFF, upload.id, {});
    await failJob(ctx.db, STAFF, upload.id, { reason: 'Warping', wastedWeightG: 5 });
    await startJob(ctx.db, STAFF, library.id, {});
    await completeJob(ctx.db, STAFF, library.id, { actualWeightG: 13, actualTimeSeconds: 1900 });
    const paidAt = new Date(now.getTime() - 30 * 3600 * 1000);
    await ctx.db.update(orders).set({ paidAt }).where(eq(orders.id, order.id));
    await ctx.db
      .update(shipments)
      .set({ shippedAt: new Date(paidAt.getTime() + 26 * 3600 * 1000) })
      .where(eq(shipments.orderId, order.id));

    const ops = await operationsReport(ctx.db, range());
    expect(ops).toMatchObject({ completedJobs: 1, failedJobs: 1, failureRatePct: 50, shippedOrders: 1 });
    expect(ops.medianLeadTimeHours).toBeCloseTo(26, 5);
    expect(ops.printHours).toBeCloseTo(1900 / 3600, 5);
  });

  it('builds the calibration report from finished jobs and never passes on too little data', async () => {
    const data = await calibrationData(ctx.db);
    expect(data.report.runs).toBeGreaterThanOrEqual(1);
    expect(data.report.gatePass).toBe(false);
    const [printer] = await ctx.db.select().from(printers).limit(1);
    if (!printer) throw new Error('printer');
    const entry = data.printers.find((p) => p.printerId === printer.id);
    expect(entry).toMatchObject({ name: printer.name, currentFactor: 1 });
    // The library job: 1900 s actual vs 1800 s estimated.
    expect(entry?.suggestedFactor).toBeCloseTo(1900 / 1800, 5);
  });

  it('applies a suggested time factor to the printer only within sane bounds, with an audit row', async () => {
    const [printer] = await ctx.db.select().from(printers).limit(1);
    if (!printer) throw new Error('printer');
    await expect(applyTimeFactor(ctx.db, OWNER, printer.id, 3)).rejects.toMatchObject({
      code: 'factor_invalid',
    });
    await applyTimeFactor(ctx.db, OWNER, printer.id, 1.0556);
    const [row] = await ctx.db.select().from(printers).where(eq(printers.id, printer.id));
    expect(row?.timeCorrectionFactor).toBe(1.0556);
    const audits = await ctx.db.select().from(auditLogs).where(eq(auditLogs.action, 'printer.time_factor'));
    expect(audits[0]?.payloadJson).toMatchObject({ from: 1, to: 1.0556 });
  });

  it('counts distinct sessions per funnel stage inside the range', async () => {
    await ctx.db
      .delete(funnelEvents)
      .where(inArray(funnelEvents.event, ['visit', 'upload_created', 'quote_created']));
    await ctx.db.insert(funnelEvents).values([
      { event: 'visit', sessionId: 'v1' },
      { event: 'visit', sessionId: 'v2' },
      { event: 'visit', sessionId: 'v2' },
      { event: 'visit', sessionId: 'v3' },
      { event: 'upload_created', sessionId: 'u1' },
      { event: 'quote_created', sessionId: 'u1' },
      { event: 'quote_created', sessionId: 'u1' },
      { event: 'visit', sessionId: 'old', occurredAt: new Date('2025-01-01T00:00:00Z') },
    ]);
    const steps = await funnelData(ctx.db, range());
    expect(steps.map((s) => [s.stage, s.sessions])).toEqual(
      expect.arrayContaining([
        ['visit', 3],
        ['upload_created', 1],
        ['quote_created', 1],
      ]),
    );
    expect(steps[0]?.stage).toBe('visit');
  });

  it('summarises open orders, printers and low stock for the overview', async () => {
    const before = await overviewData(ctx.db);
    await fx.createPaidOrder();
    const after = await overviewData(ctx.db);
    const queued = (o: typeof before) => o.orders.find((x) => x.status === 'queued')?.count ?? 0;
    expect(queued(after)).toBe(queued(before) + 1);
    expect(after.orders.map((o) => o.status)).toEqual([
      'awaiting_payment',
      'paid',
      'queued',
      'printing',
      'qc',
      'packed',
      'shipped',
    ]);
    expect(after.printers).toHaveLength(1);
    await ctx.db
      .update(filaments)
      .set({ stockGrams: 50, reservedGrams: 0 })
      .where(eq(filaments.id, fx.merahId));
    const low = await overviewData(ctx.db);
    expect(low.criticalStock.find((f) => f.id === fx.merahId)).toMatchObject({
      availableGrams: 50,
      materialCode: 'PLA',
    });
  });
});
