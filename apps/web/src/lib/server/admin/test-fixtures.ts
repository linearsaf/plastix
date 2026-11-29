// Test-only helpers shared by the admin integration tests; never imported by app code.
import {
  type Database,
  filaments,
  materials,
  modelFiles,
  orderItems,
  orders,
  payments,
  printerNozzles,
  printers,
  qualityPresets,
  seed,
  shipments,
  sliceResults,
  user,
} from '@plastix/db';
import { sign } from '@plastix/duitku';
import type { Mailer, MailMessage } from '@plastix/mail';
import { eq, inArray } from 'drizzle-orm';
import { getDuitkuRuntime } from '../duitku.ts';
import { processDuitkuWebhook } from '../orders.ts';

export class RecordingMailer implements Mailer {
  sent: MailMessage[] = [];
  async send(msg: MailMessage) {
    this.sent.push(msg);
  }
}

export const CUSTOMER = 'adm-cust';
export const STAFF = 'adm-operator';
export const OWNER = 'adm-owner';

const duitku = getDuitkuRuntime({ NODE_ENV: 'test' });

/** Seeds the shop plus one customer, an operator and an owner; builds orders on demand. */
export async function adminFixtures(db: Database) {
  await seed(db);
  await db.insert(user).values([
    { id: CUSTOMER, name: 'Pelanggan Admin', email: 'cust-admin@example.test', emailVerified: true },
    { id: STAFF, name: 'Operator', email: 'op@example.test', emailVerified: true, role: 'operator' },
    { id: OWNER, name: 'Owner', email: 'owner@example.test', emailVerified: true, role: 'owner' },
  ]);
  const fils = await db
    .select()
    .from(filaments)
    .where(inArray(filaments.slug, ['pla-hijau', 'pla-merah']));
  const hijauId = fils.find((f) => f.slug === 'pla-hijau')?.id ?? '';
  const merahId = fils.find((f) => f.slug === 'pla-merah')?.id ?? '';
  let seq = 0;

  const filament = async (id: string) => (await db.select().from(filaments).where(eq(filaments.id, id)))[0];
  const reserved = async (id: string) => (await filament(id))?.reservedGrams ?? -1;

  /**
   * An awaiting-payment order: a two-colour upload line (2 units, sliced into two plates) and a
   * single-colour library line without a server slice. Total Rp100.000.
   */
  async function createUnpaidOrder() {
    seq += 1;
    const [printer] = await db.select().from(printers).limit(1);
    const [nozzle] = await db.select().from(printerNozzles).where(eq(printerNozzles.diameterMm, 0.4));
    const [pla] = await db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    if (!printer || !nozzle || !pla || !standar) throw new Error('seed incomplete');
    const [model] = await db
      .insert(modelFiles)
      .values({
        ownerId: CUSTOMER,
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
    const [slice] = await db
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
        outputStorageKey: `slices/${seq}.gcode.3mf`,
        partsJson: [
          {
            partIndex: 0,
            weightG: 15,
            printTimeSeconds: 2000,
            layerCount: 100,
            outputStorageKey: `slices/${seq}.gcode.3mf`,
          },
          {
            partIndex: 1,
            weightG: 10,
            printTimeSeconds: 1600,
            layerCount: 80,
            outputStorageKey: `slices/${seq}_p1.gcode.3mf`,
          },
        ],
      })
      .returning();
    const orderNumber = `PLX-TEST-${seq}`;
    const [order] = await db
      .insert(orders)
      .values({
        orderNumber,
        userId: CUSTOMER,
        subtotalIdr: 90_000,
        shippingCostIdr: 10_000,
        totalIdr: 100_000,
        shippingAddressSnapshotJson: { cityName: 'Tuban' },
        paymentExpiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning();
    if (!order || !slice) throw new Error('order');
    await db.insert(orderItems).values([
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
        pricingSnapshotJson: { materialCode: 'PLA', slotFilamentIds: [hijauId, merahId] },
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
        pricingSnapshotJson: { materialCode: 'PLA' },
      },
    ]);
    await db.insert(payments).values({ orderId: order.id, amountIdr: 100_000, paymentMethod: 'SP' });
    await db
      .insert(shipments)
      .values({ orderId: order.id, serviceCode: 'EZ', weightGrams: 200, shippingCostIdr: 10_000 });
    return { order, model, slice };
  }

  /** A signed Duitku success callback through the real webhook handler. */
  const webhook = (orderNumber: string, amount = 100_000) =>
    processDuitkuWebhook(
      db,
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
    if (res.status !== 200) throw new Error(`webhook failed: ${res.status}`);
    return created;
  }

  return { hijauId, merahId, filament, reserved, createUnpaidOrder, createPaidOrder, webhook };
}
