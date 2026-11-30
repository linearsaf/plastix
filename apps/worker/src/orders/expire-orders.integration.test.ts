import { auditLogs, orders, payments, user } from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import type { Mailer, MailMessage } from '@plastix/mail';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expireUnpaidOrders } from './expire-orders.ts';

const describeWithDocker = dockerAvailable ? describe : describe.skip;

describeWithDocker('expireUnpaidOrders integration', () => {
  let dbHandle: Awaited<ReturnType<typeof startMigratedDb>>;

  beforeAll(async () => {
    dbHandle = await startMigratedDb();
  }, 120_000);

  afterAll(async () => {
    await dbHandle?.stop();
  });

  it('expires overdue awaiting_payment orders, ignores fresh ones, writes audit logs and emails customer', async () => {
    const { db } = dbHandle;
    const customerId = 'usr-expire-test';
    await db.insert(user).values({
      id: customerId,
      name: 'Budi Pemesan',
      email: 'budi-expire@example.test',
      emailVerified: true,
    });

    const now = new Date('2026-11-29T10:00:00.000Z');
    const pastExpiry = new Date(now.getTime() - 60_000);
    const futureExpiry = new Date(now.getTime() + 60 * 60_000);

    const [expiredOrder] = await db
      .insert(orders)
      .values({
        orderNumber: 'PLX-EXP-001',
        userId: customerId,
        status: 'awaiting_payment',
        subtotalIdr: 45_000,
        shippingCostIdr: 12_000,
        totalIdr: 57_000,
        shippingAddressSnapshotJson: { recipientName: 'Budi' },
        paymentExpiresAt: pastExpiry,
      })
      .returning();

    const [freshOrder] = await db
      .insert(orders)
      .values({
        orderNumber: 'PLX-EXP-002',
        userId: customerId,
        status: 'awaiting_payment',
        subtotalIdr: 30_000,
        shippingCostIdr: 12_000,
        totalIdr: 42_000,
        shippingAddressSnapshotJson: { recipientName: 'Budi' },
        paymentExpiresAt: futureExpiry,
      })
      .returning();

    if (!expiredOrder || !freshOrder) {
      throw new Error('Expected inserted test orders');
    }

    await db.insert(payments).values([
      {
        orderId: expiredOrder.id,
        gateway: 'DUITKU',
        gatewayRef: 'REF-EXP-1',
        paymentMethod: 'SP',
        amountIdr: 57_000,
        status: 'PENDING',
        expiresAt: pastExpiry,
      },
      {
        orderId: freshOrder.id,
        gateway: 'DUITKU',
        gatewayRef: 'REF-EXP-2',
        paymentMethod: 'SP',
        amountIdr: 42_000,
        status: 'PENDING',
        expiresAt: futureExpiry,
      },
    ]);

    const sent: MailMessage[] = [];
    const mailer: Mailer = {
      async send(msg) {
        sent.push(msg);
      },
    };

    const result = await expireUnpaidOrders(db, {
      appUrl: 'https://plastix.example.test',
      mailer,
      now,
    });

    expect(result.expiredOrderNumbers).toEqual(['PLX-EXP-001']);
    expect(result.emailed).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe('budi-expire@example.test');
    expect(sent[0]?.subject).toContain('PLX-EXP-001');

    const [expiredRow] = await db.select().from(orders).where(eq(orders.id, expiredOrder.id));
    expect(expiredRow?.status).toBe('cancelled');
    expect(expiredRow?.closedAt?.toISOString()).toBe(now.toISOString());

    const [freshRow] = await db.select().from(orders).where(eq(orders.id, freshOrder.id));
    expect(freshRow?.status).toBe('awaiting_payment');
    expect(freshRow?.closedAt).toBeNull();

    const [expiredPayment] = await db.select().from(payments).where(eq(payments.orderId, expiredOrder.id));
    expect(expiredPayment?.status).toBe('EXPIRED');

    const [freshPayment] = await db.select().from(payments).where(eq(payments.orderId, freshOrder.id));
    expect(freshPayment?.status).toBe('PENDING');

    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, expiredOrder.id));
    expect(logs.some((l) => l.action === 'order.expired')).toBe(true);
  });
});
