// @vitest-environment node
import {
  auditLogs,
  filaments,
  materials,
  modelFiles,
  orderItems,
  orders,
  payments,
  printerNozzles,
  printers,
  productionJobs,
  qualityPresets,
  refunds,
  seed,
  shipments,
  sliceResults,
  user,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { sign } from '@plastix/duitku';
import type { Mailer, MailMessage } from '@plastix/mail';
import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDuitkuRuntime } from '../duitku.ts';
import { processDuitkuWebhook } from '../orders.ts';
import {
  AdminOrderError,
  advanceOrder,
  cancelOrder,
  getAdminOrder,
  listAdminOrders,
  recordRefund,
} from './admin-orders.ts';
import { syncOrderProgress } from './production-sync.ts';

class RecordingMailer implements Mailer {
  sent: MailMessage[] = [];
  async send(msg: MailMessage) {
    this.sent.push(msg);
  }
}

const duitku = getDuitkuRuntime({ NODE_ENV: 'test' });
const STAFF = 'adm-operator';
const OWNER = 'adm-owner';

describe.skipIf(!dockerAvailable)('admin orders & paid webhook (M9 Task 3)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let hijauId = '';
  let merahId = '';
  let seq = 0;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    await seed(ctx.db);
    await ctx.db.insert(user).values([
      { id: 'adm-cust', name: 'Pelanggan Admin', email: 'cust-admin@example.test', emailVerified: true },
      { id: STAFF, name: 'Operator', email: 'op@example.test', emailVerified: true, role: 'operator' },
      { id: OWNER, name: 'Owner', email: 'owner@example.test', emailVerified: true, role: 'owner' },
    ]);
    const fils = await ctx.db
      .select()
      .from(filaments)
      .where(inArray(filaments.slug, ['pla-hijau', 'pla-merah']));
    hijauId = fils.find((f) => f.slug === 'pla-hijau')?.id ?? '';
    merahId = fils.find((f) => f.slug === 'pla-merah')?.id ?? '';
  }, 180_000);

  afterAll(async () => ctx?.stop());

  const reserved = async (id: string) =>
    (await ctx.db.select().from(filaments).where(eq(filaments.id, id)))[0]?.reservedGrams ?? -1;

  /** An awaiting-payment order with a two-colour upload line (2 units) and a single-colour line. */
  async function createUnpaidOrder() {
    seq += 1;
    const [printer] = await ctx.db.select().from(printers).limit(1);
    const [nozzle] = await ctx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    if (!printer || !nozzle || !pla || !standar) throw new Error('seed incomplete');
    const [model] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: 'adm-cust',
        originalFilename: `bracket-${seq}.stl`,
        sha256: String(seq).padStart(64, 'a'),
        format: 'stl',
        sizeBytes: 1000,
        storageKey: `uploads/${seq}.stl`,
        sourceType: 'UPLOAD',
        expiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning();
    if (!model) throw new Error('model');
    const [slice] = await ctx.db
      .insert(sliceResults)
      .values({
        modelFileId: model.id,
        printerId: printer.id,
        nozzleId: nozzle.id,
        presetId: standar.id,
        materialId: pla.id,
        slotCount: 2,
        slotWeightsJson: [20, 5],
        filamentWeightG: 25,
        printTimeSeconds: 3600,
      })
      .returning();
    const orderNumber = `PLX-TEST-${seq}`;
    const [order] = await ctx.db
      .insert(orders)
      .values({
        orderNumber,
        userId: 'adm-cust',
        subtotalIdr: 90_000,
        shippingCostIdr: 10_000,
        totalIdr: 100_000,
        shippingAddressSnapshotJson: { cityName: 'Tuban' },
        paymentExpiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning();
    if (!order || !slice) throw new Error('order');
    await ctx.db.insert(orderItems).values([
      {
        orderId: order.id,
        itemType: 'UPLOAD_PRINT',
        title: 'Bracket',
        modelFileId: model.id,
        sliceResultId: slice.id,
        filamentId: hijauId,
        presetId: standar.id,
        nozzleDiameterMm: 0.4,
        quantity: 2,
        estimatedWeightG: 50,
        estimatedTimeSeconds: 7200,
        lockedUnitPriceIdr: 30_000,
        lockedLineTotalIdr: 60_000,
        pricingSnapshotJson: { slotFilamentIds: [hijauId, merahId] },
      },
      {
        orderId: order.id,
        itemType: 'LIBRARY_PRINT',
        title: 'Stand',
        filamentId: merahId,
        nozzleDiameterMm: 0.4,
        quantity: 1,
        estimatedWeightG: 12.3,
        estimatedTimeSeconds: 1800,
        lockedUnitPriceIdr: 30_000,
        lockedLineTotalIdr: 30_000,
        pricingSnapshotJson: {},
      },
    ]);
    await ctx.db.insert(payments).values({ orderId: order.id, amountIdr: 100_000, paymentMethod: 'SP' });
    await ctx.db
      .insert(shipments)
      .values({ orderId: order.id, serviceCode: 'EZ', weightGrams: 200, shippingCostIdr: 10_000 });
    return { order, model };
  }

  const webhook = (orderNumber: string, amount = 100_000) =>
    processDuitkuWebhook(
      ctx.db,
      new Request('http://localhost:3000/api/webhooks/duitku', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          merchantCode: duitku.merchantCode,
          amount: String(amount),
          merchantOrderId: orderNumber,
          paymentCode: 'SP',
          resultCode: '00',
          reference: `REF-${orderNumber}`,
          signature: sign.callback(duitku.merchantCode, String(amount), orderNumber, duitku.apiKey),
        }).toString(),
      }),
      { duitku, mailer: null, clientIp: '127.0.0.1' },
    );

  async function createPaidOrder() {
    const created = await createUnpaidOrder();
    const res = await webhook(created.order.orderNumber);
    expect(res.status).toBe(200);
    return created;
  }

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

    expect(await advanceOrder(ctx.db, STAFF, order.orderNumber, { step: 'qc_pass' }, deps)).toBe('packed');
    await expect(
      advanceOrder(ctx.db, STAFF, order.orderNumber, { step: 'ship', awb: 'JP-12' }, deps),
    ).rejects.toMatchObject({ code: 'awb_invalid' });
    expect(
      await advanceOrder(ctx.db, STAFF, order.orderNumber, { step: 'ship', awb: 'jp 1234 567890' }, deps),
    ).toBe('shipped');
    const [ship] = await ctx.db.select().from(shipments).where(eq(shipments.orderId, order.id));
    expect(ship?.awbNumber).toBe('JP1234567890');
    expect(ship?.shippedAt).toBeInstanceOf(Date);
    expect(mailer.sent.at(-1)?.text).toContain('JP1234567890');

    expect(await advanceOrder(ctx.db, STAFF, order.orderNumber, { step: 'complete' }, deps)).toBe(
      'completed',
    );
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

  it('cancels a queued order, drops its jobs and releases the reserved stock', async () => {
    const mailer = new RecordingMailer();
    const hijauBefore = await reserved(hijauId);
    const { order } = await createPaidOrder();
    expect(await reserved(hijauId)).toBe(hijauBefore + 40);

    await expect(
      cancelOrder(ctx.db, OWNER, order.orderNumber, { reason: '  ' }, { mailer, appUrl: 'http://x' }),
    ).rejects.toMatchObject({ code: 'reason_required' });
    await cancelOrder(
      ctx.db,
      OWNER,
      order.orderNumber,
      { reason: 'Stok habis' },
      { mailer, appUrl: 'http://x' },
    );

    const detail = await getAdminOrder(ctx.db, order.orderNumber);
    expect(detail?.order.status).toBe('cancelled');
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
