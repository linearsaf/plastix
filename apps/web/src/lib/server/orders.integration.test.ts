// @vitest-environment node
import {
  catalogItems,
  categories,
  filaments,
  funnelEvents,
  licenses,
  materials,
  modelFiles,
  orders,
  payments,
  printerNozzles,
  printers,
  productionJobs,
  qualityPresets,
  seed,
  shipments,
  shopSettings,
  sliceResults,
  user,
} from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import { sign } from '@plastix/duitku';
import type { Mailer, MailMessage } from '@plastix/mail';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addLibraryItemToCart } from './cart.ts';
import { getDuitkuRuntime } from './duitku.ts';
import {
  buildCustomerInvoicePdf,
  createCheckoutOrder,
  getCustomerOrder,
  listCustomerOrders,
  OrderError,
  processDuitkuWebhook,
} from './orders.ts';

class RecordingMailer implements Mailer {
  sent: MailMessage[] = [];
  async send(msg: MailMessage) {
    this.sent.push(msg);
  }
}

describe.skipIf(!dockerAvailable)('orders & duitku webhook integration', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    await seed(ctx.db);
  }, 180_000);

  afterAll(async () => {
    await ctx?.stop();
  });

  async function seedCatalogAndUser() {
    await ctx.db
      .insert(user)
      .values([
        {
          id: 'ord-u1',
          name: 'Pembeli Terverifikasi',
          email: 'buyer-ok@example.test',
          emailVerified: true,
          role: 'customer',
        },
        {
          id: 'ord-unverified',
          name: 'Belum Verifikasi',
          email: 'unverified@example.test',
          emailVerified: false,
          role: 'customer',
        },
      ])
      .onConflictDoNothing();

    const [printer] = await ctx.db.select().from(printers).limit(1);
    const [nozzle] = await ctx.db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    const [cat] = await ctx.db.select().from(categories).limit(1);
    const [plaHijau] = await ctx.db.select().from(filaments).where(eq(filaments.slug, 'pla-hijau'));
    if (!printer || !nozzle || !pla || !standar || !cat || !plaHijau) throw new Error('seed incomplete');

    const [model] = await ctx.db
      .insert(modelFiles)
      .values({
        originalFilename: 'stand.stl',
        sha256: 'e'.repeat(64),
        format: 'stl',
        sizeBytes: 1800,
        storageKey: 'catalog/stand/stand.stl',
        dimXMm: 70,
        dimYMm: 80,
        dimZMm: 75,
        sourceType: 'CATALOG',
      })
      .returning();
    const [lic] = await ctx.db.insert(licenses).values({ type: 'SAF_OWNED' }).returning();
    if (!model || !lic) throw new Error('model/lic insert failed');

    await ctx.db.insert(sliceResults).values({
      modelFileId: model.id,
      printerId: printer.id,
      nozzleId: nozzle.id,
      presetId: standar.id,
      materialId: pla.id,
      scaleFactorBp: 10_000,
      orientationHash: 'auto',
      profileVersion: '02.09.02.62+stock',
      filamentWeightG: 32,
      printTimeSeconds: 3600,
    });

    const [item] = await ctx.db
      .insert(catalogItems)
      .values({
        title: 'Stand HP Order Test',
        slug: `stand-order-${Date.now()}`,
        description: 'Stand HP test checkout.',
        primaryCategoryId: cat.id,
        modelFileId: model.id,
        licenseId: lic.id,
        allowedMaterialCodes: ['PLA'],
        designSource: 'SAF_OWNED',
        ipCleared: true,
        noFoodSafeClaim: true,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      })
      .returning();
    if (!item) throw new Error('catalog insert failed');

    return { item, plaHijau };
  }

  it('enforces emailVerified + softLaunch allowlist, locks prices, verifies webhook, creates production job & PDF', async () => {
    const { item, plaHijau } = await seedCatalogAndUser();
    const duitku = getDuitkuRuntime({ NODE_ENV: 'test' });
    const mailer = new RecordingMailer();

    // 1. Unverified email is rejected
    await expect(
      createCheckoutOrder(
        ctx.db,
        { id: 'ord-unverified', email: 'unverified@example.test', name: 'X', emailVerified: false },
        {
          address: {
            label: 'Rumah',
            recipientName: 'X',
            phone: '081234567890',
            street: 'Jl. Merdeka 10, Jakarta',
            destinationId: '10110',
            provinceName: 'DKI Jakarta',
            cityName: 'Jakarta Pusat',
            districtName: 'Gambir',
            isDefault: true,
          },
          saveAddress: false,
          serviceCode: 'EZ',
          paymentMethod: 'SP',
          locale: 'id',
        },
        { duitku, mailer },
      ),
    ).rejects.toMatchObject({ code: 'email_unverified' });

    // 2. Soft-launch allowlist blocks non-invited email
    await ctx.db
      .insert(shopSettings)
      .values({ id: 1, softLaunch: true, checkoutAllowlist: ['other@example.test'] })
      .onConflictDoUpdate({
        target: shopSettings.id,
        set: { softLaunch: true, checkoutAllowlist: ['other@example.test'] },
      });

    await addLibraryItemToCart(ctx.db, 'ord-u1', {
      catalogItemId: item.id,
      materialCode: 'PLA',
      presetCode: 'standar',
      filamentId: plaHijau.id,
      quantity: 2,
    });

    await expect(
      createCheckoutOrder(
        ctx.db,
        { id: 'ord-u1', email: 'buyer-ok@example.test', name: 'Pembeli', emailVerified: true },
        {
          address: {
            label: 'Rumah',
            recipientName: 'Pembeli',
            phone: '081234567890',
            street: 'Jl. Merdeka 10, Jakarta',
            destinationId: '10110',
            provinceName: 'DKI Jakarta',
            cityName: 'Jakarta Pusat',
            districtName: 'Gambir',
            isDefault: true,
          },
          saveAddress: true,
          serviceCode: 'EZ',
          paymentMethod: 'SP',
          locale: 'id',
        },
        { duitku, mailer },
      ),
    ).rejects.toThrow(OrderError);

    // 3. Allow email -> checkout creates awaiting_payment order, clears cart, sends awaiting email
    await ctx.db
      .update(shopSettings)
      .set({ checkoutAllowlist: ['buyer-ok@example.test'] })
      .where(eq(shopSettings.id, 1));

    const order = await createCheckoutOrder(
      ctx.db,
      { id: 'ord-u1', email: 'buyer-ok@example.test', name: 'Pembeli', emailVerified: true },
      {
        address: {
          label: 'Rumah',
          recipientName: 'Pembeli',
          phone: '081234567890',
          street: 'Jl. Merdeka 10, Jakarta',
          destinationId: '10110',
          provinceName: 'DKI Jakarta',
          cityName: 'Jakarta Pusat',
          districtName: 'Gambir',
          isDefault: true,
        },
        saveAddress: true,
        serviceCode: 'EZ',
        paymentMethod: 'SP',
        locale: 'id',
      },
      { duitku, mailer },
    );

    expect(order).toBeTruthy();
    if (!order) throw new Error('order missing');
    expect(order.status).toBe('awaiting_payment');
    expect(order.payment?.qrString).toBeTruthy();
    expect(mailer.sent).toHaveLength(1);

    const webhookBody = new URLSearchParams({
      merchantCode: duitku.merchantCode,
      amount: String(order.totalIdr),
      merchantOrderId: order.orderNumber,
      paymentCode: 'SP',
      resultCode: '00',
      reference: order.payment?.gatewayRef ?? 'DEV-REF',
      signature: sign.callback(duitku.merchantCode, String(order.totalIdr), order.orderNumber, duitku.apiKey),
    }).toString();

    // 4. Reject non-Duitku external IP when local webhook not explicitly allowed
    const strictRuntime = { ...duitku, allowLocalWebhook: false };
    const forbidden = await processDuitkuWebhook(
      ctx.db,
      new Request('http://localhost:3000/api/webhooks/duitku', { method: 'POST', body: webhookBody }),
      { duitku: strictRuntime, mailer, clientIp: '1.2.3.4' },
    );
    expect(forbidden.status).toBe(403);

    // 5. Valid callback marks order paid, creates productionJobs, sends email + PDF invoice
    const okRes = await processDuitkuWebhook(
      ctx.db,
      new Request('http://localhost:3000/api/webhooks/duitku', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: webhookBody,
      }),
      { duitku, mailer, clientIp: '127.0.0.1' },
    );
    expect(okRes.status).toBe(200);

    const [paidOrder] = await ctx.db.select().from(orders).where(eq(orders.orderNumber, order.orderNumber));
    // Paid → Antre automatically once the production job exists (M9-Q1).
    expect(paidOrder?.status).toBe('queued');
    expect(paidOrder?.paidAt).toBeInstanceOf(Date);

    const [paidPayment] = await ctx.db.select().from(payments).where(eq(payments.orderId, order.id));
    expect(paidPayment?.status).toBe('PAID');

    const jobs = await ctx.db
      .select()
      .from(productionJobs)
      .where(eq(productionJobs.orderItemId, order.items[0]?.id ?? ''));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.status).toBe('QUEUED');

    // Paid email carries PDF attachment
    expect(mailer.sent).toHaveLength(2);
    expect(mailer.sent[1]?.attachments?.[0]?.contentType).toBe('application/pdf');

    const pdf = await buildCustomerInvoicePdf(ctx.db, 'ord-u1', order.orderNumber);
    expect(pdf).toBeTruthy();
    expect(new TextDecoder().decode(pdf?.slice(0, 5))).toBe('%PDF-');

    // Duplicate callback is idempotent
    const dupRes = await processDuitkuWebhook(
      ctx.db,
      new Request('http://localhost:3000/api/webhooks/duitku', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: webhookBody,
      }),
      { duitku, mailer, clientIp: '127.0.0.1' },
    );
    expect(dupRes.status).toBe(200);
    expect(await dupRes.json()).toMatchObject({ ok: true, idempotent: true });

    const paidEvents = await ctx.db
      .select()
      .from(funnelEvents)
      .where(eq(funnelEvents.refId, order.orderNumber));
    expect(paidEvents.map((e) => e.event)).toEqual(['checkout_started', 'order_paid']);

    // M10-Q6: customers see the courier's last status only; the full timeline stays in the admin.
    await ctx.db
      .update(shipments)
      .set({
        trackingStatus: 'Paket dalam perjalanan',
        trackingChangedAt: new Date(),
        trackingCheckedAt: new Date(),
        trackingHistoryJson: [
          { at: '2026-12-05 07:30:00', description: 'Paket dibawa kurir', city: 'JAKARTA' },
        ],
      })
      .where(eq(shipments.orderId, order.id));
    const expectedKeys = [
      'awbNumber',
      'courier',
      'id',
      'serviceCode',
      'shippingCostIdr',
      'status',
      'trackingStatus',
      'volumetricWeightGrams',
      'weightGrams',
    ];
    const single = await getCustomerOrder(ctx.db, 'ord-u1', order.orderNumber);
    expect(single?.shipment?.trackingStatus).toBe('Paket dalam perjalanan');
    expect(Object.keys(single?.shipment ?? {}).sort()).toEqual(expectedKeys);
    const listed = (await listCustomerOrders(ctx.db, 'ord-u1')).find((o) => o.id === order.id);
    expect(Object.keys(listed?.shipment ?? {}).sort()).toEqual(expectedKeys);
    expect(JSON.stringify([single, listed])).not.toContain('trackingHistoryJson');
  });
});
