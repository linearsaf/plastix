// @vitest-environment node
import {
  auditLogs,
  modelFiles,
  orderItems,
  orders,
  payments,
  printers,
  productionJobs,
  refunds,
  shipments,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AdminOrderError,
  advanceOrder,
  cancelOrder,
  getAdminOrder,
  listAdminOrders,
  recordRefund,
  refreshTracking,
} from './admin-orders.ts';
import { syncOrderProgress } from './production-sync.ts';
import { adminFixtures, OWNER, RecordingMailer, STAFF } from './test-fixtures.ts';

describe.skipIf(!dockerAvailable)('admin orders & paid webhook (M9 Task 3)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let fx: Awaited<ReturnType<typeof adminFixtures>>;
  let hijauId = '';
  let merahId = '';

  beforeAll(async () => {
    ctx = await startMigratedDb();
    fx = await adminFixtures(ctx.db);
    ({ hijauId, merahId } = fx);
  }, 180_000);

  afterAll(async () => ctx?.stop());

  const reserved = (id: string) => fx.reserved(id);
  const createUnpaidOrder = () => fx.createUnpaidOrder();
  const createPaidOrder = () => fx.createPaidOrder();
  const webhook = (orderNumber: string) => fx.webhook(orderNumber);

  it('still queues a paid order while the printer is in maintenance', async () => {
    await ctx.db.update(printers).set({ status: 'MAINTENANCE' });
    try {
      const { order } = await createPaidOrder();
      const [row] = await ctx.db.select().from(orders).where(eq(orders.id, order.id));
      expect(row?.status).toBe('queued');
      const jobs = await ctx.db
        .select()
        .from(productionJobs)
        .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
        .where(eq(orderItems.orderId, order.id));
      expect(jobs).toHaveLength(2);
    } finally {
      await ctx.db.update(printers).set({ status: 'ACTIVE' });
    }
  });

  it('moves a paid order to the queue, reserves stock per AMS slot and keeps the upload file', async () => {
    const hijauBefore = await reserved(hijauId);
    const merahBefore = await reserved(merahId);
    const { order, model } = await createPaidOrder();

    const [row] = await ctx.db.select().from(orders).where(eq(orders.id, order.id));
    expect(row?.status).toBe('queued');

    const jobs = await ctx.db
      .select()
      .from(productionJobs)
      .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
      .where(eq(orderItems.orderId, order.id));
    expect(jobs).toHaveLength(2);
    expect(jobs.every((j) => j.production_jobs.status === 'QUEUED')).toBe(true);
    const upload = jobs.find((j) => j.order_items.itemType === 'UPLOAD_PRINT');
    expect(upload?.production_jobs.reservedGramsJson).toEqual({ [hijauId]: 40, [merahId]: 10 });

    // 40 + 10 on the upload line, 13 (12.3 rounded up) on the library line
    expect(await reserved(hijauId)).toBe(hijauBefore + 40);
    expect(await reserved(merahId)).toBe(merahBefore + 23);

    const [file] = await ctx.db.select().from(modelFiles).where(eq(modelFiles.id, model.id));
    expect(file?.expiresAt).toBeNull();
  });

  it('lists active orders and finds them by order number or email', async () => {
    const { order } = await createPaidOrder();
    const active = await listAdminOrders(ctx.db, { status: 'active' });
    expect(active.items.map((o) => o.orderNumber)).toContain(order.orderNumber);
    const byNumber = await listAdminOrders(ctx.db, { q: order.orderNumber.toLowerCase() });
    expect(byNumber.items.map((o) => o.orderNumber)).toEqual([order.orderNumber]);
    const byEmail = await listAdminOrders(ctx.db, { q: 'cust-admin@' });
    expect(byEmail.total).toBeGreaterThan(0);
    const awaiting = await listAdminOrders(ctx.db, { status: 'awaiting_payment' });
    expect(awaiting.items.map((o) => o.orderNumber)).not.toContain(order.orderNumber);
  });

  it('shows the detail with jobs, AMS slots, the next manual steps and the refundable amount', async () => {
    const { order } = await createPaidOrder();
    const detail = await getAdminOrder(ctx.db, order.orderNumber);
    expect(detail?.order.status).toBe('queued');
    expect(detail?.manualSteps).toEqual(['cancel']);
    expect(detail?.refundableIdr).toBe(100_000);
    expect(detail?.items).toHaveLength(2);
    expect(detail?.items.find((i) => i.itemType === 'UPLOAD_PRINT')?.slots.map((s) => s.filamentId)).toEqual([
      hijauId,
      merahId,
    ]);
    expect(detail?.jobs).toHaveLength(2);
    expect(detail?.history.map((h) => h.action)).toEqual(
      expect.arrayContaining(['order.paid', 'order.status']),
    );
    expect(await getAdminOrder(ctx.db, 'PLX-NOPE')).toBeNull();
  });

  it('walks QC → packed → shipped (with a valid J&T receipt) → completed, emailing the receipt', async () => {
    const mailer = new RecordingMailer();
    const deps = { mailer, appUrl: 'http://localhost:3000' };
    const { order } = await createPaidOrder();

    await expect(
      advanceOrder(ctx.db, STAFF, order.orderNumber, { step: 'ship' }, deps),
    ).rejects.toMatchObject({
      code: 'step_not_allowed',
    });

    // The production queue (Task 4) finishes every job; here the jobs are completed directly.
    const itemIds = (await ctx.db.select().from(orderItems).where(eq(orderItems.orderId, order.id))).map(
      (i) => i.id,
    );
    await ctx.db
      .update(productionJobs)
      .set({ status: 'COMPLETED', completedAt: new Date() })
      .where(inArray(productionJobs.orderItemId, itemIds));
    expect(await ctx.db.transaction((tx) => syncOrderProgress(tx, order.id, STAFF))).toBe('qc');

    const closedAtOf = async () =>
      (await ctx.db.select({ c: orders.closedAt }).from(orders).where(eq(orders.id, order.id)))[0]?.c;
    expect(await advanceOrder(ctx.db, STAFF, order.orderNumber, { step: 'qc_pass' }, deps)).toBe('packed');
    expect(await closedAtOf()).toBeNull();
    await expect(
      advanceOrder(ctx.db, STAFF, order.orderNumber, { step: 'ship', awb: 'JP-12' }, deps),
    ).rejects.toMatchObject({ code: 'awb_invalid' });
    expect(
      await advanceOrder(ctx.db, STAFF, order.orderNumber, { step: 'ship', awb: 'jp 1234 567890' }, deps),
    ).toBe('shipped');
    const [ship] = await ctx.db.select().from(shipments).where(eq(shipments.orderId, order.id));
    expect(ship?.awbNumber).toBe('JP1234567890');
    expect(ship?.shippedAt).toBeInstanceOf(Date);
    expect(await closedAtOf()).toBeNull();
    expect(mailer.sent.at(-1)?.text).toContain('JP1234567890');

    const completedAt = new Date('2026-12-01T08:00:00.000Z');
    expect(
      await advanceOrder(
        ctx.db,
        STAFF,
        order.orderNumber,
        { step: 'complete' },
        { ...deps, now: completedAt },
      ),
    ).toBe('completed');
    expect((await closedAtOf())?.toISOString()).toBe(completedAt.toISOString());
    // Manual Selesai tells the customer the order was delivered, like the tracking poller does.
    expect(mailer.sent.at(-1)?.subject).toBe(`Pesanan Taktils ${order.orderNumber} sudah diterima`);
    expect(mailer.sent.at(-1)?.text).toContain(`/pesanan/${order.orderNumber}`);
    const steps = await ctx.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, order.orderNumber), eq(auditLogs.action, 'order.step')));
    expect(steps.map((s) => (s.payloadJson as { step: string }).step)).toEqual([
      'qc_pass',
      'ship',
      'complete',
    ]);
    expect(steps.every((s) => s.actorId === STAFF)).toBe(true);
  });

  it('refreshes tracking once per 10 minutes, only for a shipped order with a receipt', async () => {
    const { order } = await createPaidOrder();
    const calls: string[] = [];
    const trigger = async (orderId: string) => {
      calls.push(orderId);
    };
    const t0 = new Date('2026-12-05T08:00:00.000Z');

    // Not shipped yet: nothing to ask the courier about.
    await expect(
      refreshTracking(ctx.db, STAFF, order.orderNumber, { trigger, now: t0 }),
    ).rejects.toMatchObject({ code: 'not_shipped', status: 409 });
    expect(calls).toEqual([]);

    await ctx.db.update(orders).set({ status: 'shipped' }).where(eq(orders.id, order.id));
    await ctx.db
      .update(shipments)
      .set({ awbNumber: 'JP1234567890', status: 'SHIPPED', shippedAt: t0 })
      .where(eq(shipments.orderId, order.id));

    await refreshTracking(ctx.db, STAFF, order.orderNumber, { trigger, now: t0 });
    expect(calls).toEqual([order.id]);
    const [row] = await ctx.db.select().from(shipments).where(eq(shipments.orderId, order.id));
    expect(row?.trackingCheckedAt?.toISOString()).toBe(t0.toISOString());

    // A double click lands inside the window and is throttled before the queue is touched.
    await expect(
      refreshTracking(ctx.db, STAFF, order.orderNumber, {
        trigger,
        now: new Date(t0.getTime() + 9 * 60_000),
      }),
    ).rejects.toMatchObject({ code: 'tracking_throttled', status: 429 });
    expect(calls).toHaveLength(1);

    await refreshTracking(ctx.db, STAFF, order.orderNumber, {
      trigger,
      now: new Date(t0.getTime() + 11 * 60_000),
    });
    expect(calls).toHaveLength(2);

    const audits = await ctx.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, order.orderNumber), eq(auditLogs.action, 'order.tracking_refresh')));
    expect(audits).toHaveLength(2);
    expect(audits.every((a) => a.actorId === STAFF)).toBe(true);
  });

  it('flags a shipment with no tracking change for 14 days in the list and the detail', async () => {
    const { order } = await createPaidOrder();
    const now = new Date('2026-12-20T00:00:00.000Z');
    await ctx.db.update(orders).set({ status: 'shipped' }).where(eq(orders.id, order.id));
    await ctx.db
      .update(shipments)
      .set({
        awbNumber: 'JP7654321098',
        status: 'SHIPPED',
        shippedAt: new Date('2026-12-05T00:00:00.000Z'),
        trackingStatus: 'Paket diterima di gudang',
        trackingHistoryJson: [{ at: '2026-12-05 10:00:00', description: 'Paket diterima', city: 'SURABAYA' }],
      })
      .where(eq(shipments.orderId, order.id));

    const list = await listAdminOrders(ctx.db, { q: order.orderNumber }, now);
    expect(list.items[0]?.trackingStale).toBe(true);
    const detail = await getAdminOrder(ctx.db, order.orderNumber, now);
    expect(detail?.shipment?.trackingStale).toBe(true);
    expect(detail?.shipment?.trackingStatus).toBe('Paket diterima di gudang');
    expect(detail?.shipment?.trackingHistory).toHaveLength(1);

    // A fresh change clears the flag.
    await ctx.db
      .update(shipments)
      .set({ trackingChangedAt: new Date('2026-12-18T00:00:00.000Z') })
      .where(eq(shipments.orderId, order.id));
    const fresh = await listAdminOrders(ctx.db, { q: order.orderNumber }, now);
    expect(fresh.items[0]?.trackingStale).toBe(false);
  });

  it('cancels a queued order, drops its jobs and releases the reserved stock', async () => {
    const mailer = new RecordingMailer();
    const hijauBefore = await reserved(hijauId);
    const { order } = await createPaidOrder();
    expect(await reserved(hijauId)).toBe(hijauBefore + 40);

    await expect(
      cancelOrder(ctx.db, OWNER, order.orderNumber, { reason: '  ' }, { mailer, appUrl: 'http://x' }),
    ).rejects.toMatchObject({ code: 'reason_required' });
    const cancelledAt = new Date('2026-12-02T09:00:00.000Z');
    await cancelOrder(
      ctx.db,
      OWNER,
      order.orderNumber,
      { reason: 'Stok habis' },
      { mailer, appUrl: 'http://x', now: cancelledAt },
    );

    const detail = await getAdminOrder(ctx.db, order.orderNumber);
    expect(detail?.order.status).toBe('cancelled');
    expect(detail?.order.closedAt?.toISOString()).toBe(cancelledAt.toISOString());
    expect(detail?.jobs).toHaveLength(0);
    expect(detail?.refundableIdr).toBe(100_000);
    expect(await reserved(hijauId)).toBe(hijauBefore);
    expect(mailer.sent.at(-1)?.text).toContain('Stok habis');
  });

  it('refuses to cancel once printing has started', async () => {
    const { order } = await createPaidOrder();
    const [item] = await ctx.db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    await ctx.db
      .update(productionJobs)
      .set({ status: 'PRINTING', startedAt: new Date() })
      .where(eq(productionJobs.orderItemId, item?.id ?? ''));
    await ctx.db.transaction((tx) => syncOrderProgress(tx, order.id, STAFF));
    await expect(
      cancelOrder(ctx.db, OWNER, order.orderNumber, { reason: 'x' }, { mailer: null, appUrl: 'http://x' }),
    ).rejects.toBeInstanceOf(AdminOrderError);
  });

  it('records partial and final manual refunds, marking the payment refunded at the end', async () => {
    const mailer = new RecordingMailer();
    const deps = { mailer, appUrl: 'http://x', now: new Date('2026-11-29T03:00:00Z') };
    const { order } = await createPaidOrder();
    await cancelOrder(ctx.db, OWNER, order.orderNumber, { reason: 'Batal' }, deps);

    const refund = { reason: 'Pesanan dibatalkan', transferDate: '2026-11-29' };
    await expect(
      recordRefund(ctx.db, OWNER, order.orderNumber, { ...refund, amountIdr: 100_001 }, deps),
    ).rejects.toMatchObject({ code: 'amount_exceeds_refundable' });

    await recordRefund(ctx.db, OWNER, order.orderNumber, { ...refund, amountIdr: 40_000 }, deps);
    let [payment] = await ctx.db.select().from(payments).where(eq(payments.orderId, order.id));
    expect(payment?.status).toBe('PAID');

    await recordRefund(
      ctx.db,
      OWNER,
      order.orderNumber,
      { ...refund, amountIdr: 60_000, transferReference: 'BCA-123', note: 'internal' },
      deps,
    );
    [payment] = await ctx.db.select().from(payments).where(eq(payments.orderId, order.id));
    expect(payment?.status).toBe('REFUNDED');
    const rows = await ctx.db.select().from(refunds).where(eq(refunds.orderId, order.id));
    expect(rows.map((r) => r.amountIdr).sort()).toEqual([40_000, 60_000]);
    expect(rows.find((r) => r.amountIdr === 60_000)).toMatchObject({
      reason: 'Pesanan dibatalkan',
      transferReference: 'BCA-123',
      createdBy: OWNER,
    });
    expect(mailer.sent.filter((m) => m.subject.includes('Refund'))).toHaveLength(2);
    expect((await getAdminOrder(ctx.db, order.orderNumber))?.refundableIdr).toBe(0);
    await expect(
      recordRefund(ctx.db, OWNER, order.orderNumber, { ...refund, amountIdr: 1 }, deps),
    ).rejects.toMatchObject({ code: 'nothing_refundable' });
  });

  it('refuses refunds on unpaid orders', async () => {
    const { order } = await createUnpaidOrder();
    await expect(
      recordRefund(
        ctx.db,
        OWNER,
        order.orderNumber,
        { amountIdr: 1, reason: 'x', transferDate: '2026-11-29' },
        { mailer: null, appUrl: 'http://x' },
      ),
    ).rejects.toMatchObject({ code: 'not_paid' });
  });

  it('flags a payment that arrives after the order was cancelled so Saf can refund it', async () => {
    const { order } = await createUnpaidOrder();
    await cancelOrder(
      ctx.db,
      OWNER,
      order.orderNumber,
      { reason: 'Batal' },
      { mailer: null, appUrl: 'http://x' },
    );
    const res = await webhook(order.orderNumber);
    expect(res.status).toBe(200);
    await webhook(order.orderNumber);
    const flags = await ctx.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, order.orderNumber), eq(auditLogs.action, 'order.paid_after_cancel')));
    expect(flags).toHaveLength(1);
    const [row] = await ctx.db.select().from(orders).where(eq(orders.id, order.id));
    expect(row?.status).toBe('cancelled');
  });
});
