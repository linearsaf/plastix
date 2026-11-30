import type { WaybillTracking } from '@plastix/core';
import { auditLogs, orders, shipments, user } from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import type { Mailer, MailMessage } from '@plastix/mail';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { trackShipments } from './track-shipments.ts';
import type { Tracker } from './tracker.ts';

const describeWithDocker = dockerAvailable ? describe : describe.skip;

const now = new Date('2026-11-30T05:00:00.000Z');
const deliveredAt = new Date('2026-11-30T03:30:00.000Z');
const appUrl = 'https://plastix.example.test';

const inTransit: WaybillTracking = {
  delivered: false,
  status: 'ON PROCESS',
  deliveredAt: null,
  events: [{ at: '2026-11-30 09:00:00', description: 'Paket dalam perjalanan', city: 'JAKARTA' }],
};
const delivered: WaybillTracking = {
  delivered: true,
  status: 'DELIVERED',
  deliveredAt,
  events: [
    { at: '2026-11-30 10:30:00', description: 'Paket diterima oleh penerima', city: 'BANDUNG' },
    { at: '2026-11-30 09:00:00', description: 'Paket dalam perjalanan', city: 'JAKARTA' },
  ],
};

describeWithDocker('trackShipments integration', () => {
  let dbHandle: Awaited<ReturnType<typeof startMigratedDb>>;
  let seq = 0;

  beforeAll(async () => {
    dbHandle = await startMigratedDb();
  }, 120_000);

  afterAll(async () => {
    await dbHandle?.stop();
  });

  async function seedShipped(awb: string) {
    const { db } = dbHandle;
    seq += 1;
    const userId = `usr-track-${seq}`;
    await db.insert(user).values({
      id: userId,
      name: 'Budi Pemesan',
      email: `budi-track-${seq}@example.test`,
      emailVerified: true,
    });
    const [order] = await db
      .insert(orders)
      .values({
        orderNumber: `PLX-TRK-${String(seq).padStart(3, '0')}`,
        userId,
        status: 'shipped',
        subtotalIdr: 45_000,
        shippingCostIdr: 12_000,
        totalIdr: 57_000,
        shippingAddressSnapshotJson: { recipientName: 'Budi' },
        paymentExpiresAt: new Date('2026-11-28T05:00:00.000Z'),
      })
      .returning();
    if (!order) throw new Error('Expected inserted order');
    await db.insert(shipments).values({
      orderId: order.id,
      weightGrams: 300,
      shippingCostIdr: 12_000,
      awbNumber: awb,
      status: 'SHIPPED',
      shippedAt: new Date('2026-11-29T05:00:00.000Z'),
    });
    return order;
  }

  const shipmentOf = async (orderId: string) => {
    const [row] = await dbHandle.db.select().from(shipments).where(eq(shipments.orderId, orderId));
    return row;
  };
  const orderOf = async (orderId: string) => {
    const [row] = await dbHandle.db.select().from(orders).where(eq(orders.id, orderId));
    return row;
  };
  const stubMailer = () => {
    const sent: MailMessage[] = [];
    const mailer: Mailer = {
      async send(msg) {
        sent.push(msg);
      },
    };
    return { sent, mailer };
  };

  it('stores events and status for an in-transit waybill', async () => {
    const order = await seedShipped('JP-TRANSIT-1');
    const { sent, mailer } = stubMailer();
    const tracker: Tracker = async () => inTransit;

    const result = await trackShipments(dbHandle.db, { tracker, mailer, appUrl, now }, { orderId: order.id });

    expect(result).toEqual({ checked: 1, changed: 1, completedOrderNumbers: [], errors: 0 });
    const row = await shipmentOf(order.id);
    expect(row?.trackingStatus).toBe('ON PROCESS');
    expect(row?.trackingHistoryJson).toEqual(inTransit.events);
    expect(row?.trackingCheckedAt?.toISOString()).toBe(now.toISOString());
    expect(row?.trackingChangedAt?.toISOString()).toBe(now.toISOString());
    expect((await orderOf(order.id))?.status).toBe('shipped');
    expect(sent).toHaveLength(0);
  });

  it('does not count an unchanged answer as a change', async () => {
    const order = await seedShipped('JP-TRANSIT-2');
    const tracker: Tracker = async () => inTransit;
    const options = { orderId: order.id };
    await trackShipments(dbHandle.db, { tracker, appUrl, now }, options);

    const later = new Date(now.getTime() + 4 * 3_600_000);
    const result = await trackShipments(dbHandle.db, { tracker, appUrl, now: later }, options);

    expect(result).toEqual({ checked: 1, changed: 0, completedOrderNumbers: [], errors: 0 });
    const row = await shipmentOf(order.id);
    expect(row?.trackingCheckedAt?.toISOString()).toBe(later.toISOString());
    expect(row?.trackingChangedAt?.toISOString()).toBe(now.toISOString());
  });

  it('completes the order when delivered', async () => {
    const order = await seedShipped('JP-DELIVERED-1');
    const { sent, mailer } = stubMailer();
    const tracker: Tracker = async () => delivered;

    const result = await trackShipments(dbHandle.db, { tracker, mailer, appUrl, now }, { orderId: order.id });

    expect(result.completedOrderNumbers).toEqual([order.orderNumber]);
    expect(result.changed).toBe(1);
    const row = await orderOf(order.id);
    expect(row?.status).toBe('completed');
    expect(row?.closedAt?.toISOString()).toBe(now.toISOString());
    const shipment = await shipmentOf(order.id);
    expect(shipment?.status).toBe('DELIVERED');
    expect(shipment?.deliveredAt?.toISOString()).toBe(deliveredAt.toISOString());
    expect(shipment?.trackingHistoryJson).toEqual(delivered.events);

    const logs = await dbHandle.db.select().from(auditLogs).where(eq(auditLogs.entityId, order.orderNumber));
    const auto = logs.filter((l) => l.action === 'order.auto_completed');
    expect(auto).toHaveLength(1);
    expect(auto[0]?.actorId).toBeNull();
    expect(auto[0]?.payloadJson).toEqual({ awb: 'JP-DELIVERED-1', from: 'shipped', to: 'completed' });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.subject).toBe(`Pesanan Plastix ${order.orderNumber} sudah diterima`);
    expect(sent[0]?.text).toContain(`${appUrl}/pesanan/${order.orderNumber}`);
  });

  it('keeps going when one waybill fails', async () => {
    const a = await seedShipped('JP-FAIL-A');
    const b = await seedShipped('JP-OK-B');
    const { sent, mailer } = stubMailer();
    const tracker: Tracker = async (awb) => {
      if (awb === 'JP-FAIL-A') throw new Error('RajaOngkir down');
      return delivered;
    };

    // Unfiltered run also sees shipments left by other tests; only ours matter here.
    const result = await trackShipments(dbHandle.db, { tracker, mailer, appUrl, now });

    expect(result.errors).toBe(1);
    expect(result.completedOrderNumbers).toContain(b.orderNumber);
    expect(result.completedOrderNumbers).not.toContain(a.orderNumber);
    expect((await orderOf(a.id))?.status).toBe('shipped');
    expect((await shipmentOf(a.id))?.trackingCheckedAt?.toISOString()).toBe(now.toISOString());
    expect((await orderOf(b.id))?.status).toBe('completed');
    expect(sent.filter((m) => m.subject.includes(b.orderNumber))).toHaveLength(1);
  });

  it('skips an order completed by staff meanwhile', async () => {
    const order = await seedShipped('JP-RACE-1');
    const { sent, mailer } = stubMailer();
    const staffClosedAt = new Date('2026-11-30T04:00:00.000Z');
    const tracker: Tracker = async () => {
      // Staff presses Selesai while the courier answer is in flight.
      await dbHandle.db
        .update(orders)
        .set({ status: 'completed', closedAt: staffClosedAt })
        .where(eq(orders.id, order.id));
      return delivered;
    };

    const result = await trackShipments(dbHandle.db, { tracker, mailer, appUrl, now }, { orderId: order.id });

    expect(result.completedOrderNumbers).toEqual([]);
    const row = await orderOf(order.id);
    expect(row?.status).toBe('completed');
    expect(row?.closedAt?.toISOString()).toBe(staffClosedAt.toISOString());
    expect((await shipmentOf(order.id))?.status).toBe('SHIPPED');
    const logs = await dbHandle.db.select().from(auditLogs).where(eq(auditLogs.entityId, order.orderNumber));
    expect(logs.filter((l) => l.action === 'order.auto_completed')).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it('limits the run to one order when orderId is given', async () => {
    const target = await seedShipped('JP-ONE-1');
    const other = await seedShipped('JP-ONE-2');
    const asked: string[] = [];
    const tracker: Tracker = async (awb) => {
      asked.push(awb);
      return inTransit;
    };

    const result = await trackShipments(dbHandle.db, { tracker, appUrl, now }, { orderId: target.id });

    expect(result.checked).toBe(1);
    expect(asked).toEqual(['JP-ONE-1']);
    expect((await shipmentOf(other.id))?.trackingCheckedAt).toBeNull();
  });
});
