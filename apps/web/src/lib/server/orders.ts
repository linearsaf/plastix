import { randomBytes } from 'node:crypto';
import { generateInvoicePdf, type OrderStatus, transition } from '@taktils/core';
import {
  addresses,
  auditLogs,
  cartItems,
  carts,
  type Database,
  funnelEvents,
  orderItems,
  orders,
  payments,
  shipments,
  shopSettings,
  user as userTable,
} from '@taktils/db';
import { isDuitkuIp, verifyCallback } from '@taktils/duitku';
import { type Mailer, type OrderEmailLocale, orderAwaitingPaymentEmail, orderPaidEmail } from '@taktils/mail';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getPathname } from '@/i18n/navigation.ts';
import { audit } from './admin/audit.ts';
import { createProductionJobsForOrder, syncOrderProgress } from './admin/production-sync.ts';
import { getCartSnapshot } from './cart.ts';
import { type DuitkuRuntime, getDuitkuRuntime } from './duitku.ts';
import { estimateCatalogShipDate } from './eta.ts';
import { getMailer } from './mail.ts';
import { latestPricingConfig } from './price.ts';
import { calculateCartParcel, createAddressSchema, createUserAddress, quoteJntRates } from './shipping.ts';

export class OrderError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const checkoutSchema = z
  .object({
    addressId: z.uuid().optional(),
    address: createAddressSchema.optional(),
    saveAddress: z.boolean().default(true),
    serviceCode: z.string().trim().min(1).max(40),
    paymentMethod: z.string().trim().min(1).max(20),
    customerNotes: z.string().trim().max(500).optional(),
    locale: z.enum(['id', 'en']).default('id'),
  })
  .refine((v) => Boolean(v.addressId || v.address), {
    message: 'addressId or address is required',
  });

export interface OrderDeps {
  duitku?: DuitkuRuntime | undefined;
  mailer?: Mailer | null | undefined;
  appUrl?: string | undefined;
}

function generateOrderNumber(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = randomBytes(3).toString('hex').toUpperCase();
  return `PLX-${y}${m}${d}-${rand}`;
}

export async function isCheckoutAllowedForEmail(db: Database, email: string): Promise<boolean> {
  const [settings] = await db.select().from(shopSettings).where(eq(shopSettings.id, 1)).limit(1);
  if (!settings?.softLaunch) return true;
  const normalized = email.trim().toLowerCase();
  return settings.checkoutAllowlist.some((allowed) => allowed.trim().toLowerCase() === normalized);
}

export async function createCheckoutOrder(
  db: Database,
  customer: { id: string; email: string; name: string; emailVerified: boolean },
  input: z.output<typeof checkoutSchema>,
  deps: OrderDeps = {},
) {
  if (!customer.emailVerified) {
    throw new OrderError('email_unverified', 403, 'Verifikasi email kamu sebelum melanjutkan ke checkout.');
  }
  if (!(await isCheckoutAllowedForEmail(db, customer.email))) {
    throw new OrderError(
      'soft_launch_restricted',
      403,
      'Checkout saat soft launch hanya dibuka untuk email undangan.',
    );
  }

  const cart = await getCartSnapshot(db, customer.id);
  if (cart.checkoutBlockedReasons.length > 0 || cart.items.length === 0) {
    throw new OrderError(
      'cart_blocked',
      400,
      'Keranjang kosong atau masih memiliki item yang belum siap checkout.',
    );
  }

  let resolvedAddress: {
    label: string;
    recipientName: string;
    phone: string;
    street: string;
    destinationId: string;
    provinceName: string;
    cityName: string;
    districtName: string;
    subdistrictName: string | null;
    postalCode: string | null;
  };

  if (input.addressId) {
    const [row] = await db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, input.addressId), eq(addresses.userId, customer.id)))
      .limit(1);
    if (!row) {
      throw new OrderError('invalid_address', 400, 'Alamat pengiriman tidak ditemukan.');
    }
    resolvedAddress = row;
  } else if (input.address) {
    if (input.saveAddress) {
      resolvedAddress = await createUserAddress(db, customer.id, input.address);
    } else {
      resolvedAddress = {
        label: input.address.label,
        recipientName: input.address.recipientName,
        phone: input.address.phone,
        street: input.address.street,
        destinationId: input.address.destinationId,
        provinceName: input.address.provinceName,
        cityName: input.address.cityName,
        districtName: input.address.districtName,
        subdistrictName: input.address.subdistrictName ?? null,
        postalCode: input.address.postalCode ?? null,
      };
    }
  } else {
    throw new OrderError('invalid_address', 400, 'Alamat pengiriman wajib diisi.');
  }

  const config = await latestPricingConfig(db);
  const parcel = calculateCartParcel(cart.items, {
    packagingWeightG: config.packagingWeightG,
    packagingPaddingMm: config.packagingPaddingMm,
  });
  const rates = await quoteJntRates(resolvedAddress.destinationId, parcel.billableWeightGrams);
  const chosenService = rates.find((r) => r.service.toLowerCase() === input.serviceCode.toLowerCase());
  if (!chosenService) {
    throw new OrderError('invalid_shipping', 400, 'Layanan ongkir J&T tidak tersedia.');
  }

  const totalPrintSeconds = cart.items.reduce((sum, item) => sum + item.printTimeSeconds * item.quantity, 0);
  const shipDateStr = await estimateCatalogShipDate(db, totalPrintSeconds);
  const estimatedCompletionAt = new Date(`${shipDateStr}T10:00:00Z`);

  const subtotalIdr = cart.subtotalIdr;
  const shippingCostIdr = chosenService.costIdr;
  const totalIdr = subtotalIdr + shippingCostIdr;

  const orderNumber = generateOrderNumber();
  const paymentExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const appUrl = deps.appUrl ?? process.env.APP_URL ?? 'http://localhost:3000';
  const orderPath = getPathname({
    locale: input.locale === 'en' ? 'en' : 'id',
    href: { pathname: '/pesanan/[orderNumber]', params: { orderNumber } },
  });
  const duitku = deps.duitku ?? getDuitkuRuntime();

  const inquiry = await duitku.createInquiry({
    merchantOrderId: orderNumber,
    paymentAmount: totalIdr,
    paymentMethod: input.paymentMethod,
    productDetails: `Taktils 3D Print ${orderNumber}`,
    email: customer.email,
    customerVaName: resolvedAddress.recipientName.slice(0, 60),
    itemDetails: [
      ...cart.items.map((item) => ({
        name: `${item.title} (${item.quantity}x)`.slice(0, 50),
        price: item.linePriceIdr,
        quantity: 1,
      })),
      {
        name: `Ongkir J&T ${chosenService.service}`.slice(0, 50),
        price: shippingCostIdr,
        quantity: 1,
      },
    ],
    callbackUrl: `${appUrl}/api/webhooks/duitku`,
    returnUrl: `${appUrl}${orderPath}`,
    expiryPeriod: 1440,
  });

  const [cartRow] = await db
    .select({ id: carts.id })
    .from(carts)
    .where(eq(carts.userId, customer.id))
    .limit(1);
  const rawRows = cartRow ? await db.select().from(cartItems).where(eq(cartItems.cartId, cartRow.id)) : [];
  const rawById = new Map(rawRows.map((r) => [r.id, r]));

  const createdOrder = await db.transaction(async (tx) => {
    const [orderRow] = await tx
      .insert(orders)
      .values({
        orderNumber,
        userId: customer.id,
        status: 'awaiting_payment',
        subtotalIdr,
        shippingCostIdr,
        totalIdr,
        shippingAddressSnapshotJson: resolvedAddress,
        estimatedCompletionAt,
        paymentExpiresAt,
        customerNotes: input.customerNotes ?? null,
      })
      .returning();
    if (!orderRow) throw new Error('Failed inserting order row');

    for (const item of cart.items) {
      const raw = rawById.get(item.id);
      await tx.insert(orderItems).values({
        orderId: orderRow.id,
        itemType: item.itemType,
        title: item.title,
        modelFileId: item.modelFileId,
        catalogItemId: item.catalogItemId,
        sliceResultId: raw?.sliceResultId ?? null,
        filamentId: item.filamentId,
        presetId: raw?.presetId ?? null,
        nozzleDiameterMm: 0.4,
        quantity: item.quantity,
        estimatedWeightG: item.weightG * item.quantity,
        estimatedTimeSeconds: item.printTimeSeconds * item.quantity,
        lockedUnitPriceIdr: item.unitPriceIdr,
        lockedLineTotalIdr: item.linePriceIdr,
        pricingSnapshotJson: {
          materialCode: item.materialCode,
          materialName: item.materialName,
          presetCode: item.presetCode,
          presetName: item.presetName,
          filamentName: item.filamentName,
          slotFilamentIds: item.slotFilamentIds,
          provisional: item.provisional,
        },
        isPriceOverridden: item.priceOverridden,
      });
    }

    await tx.insert(payments).values({
      orderId: orderRow.id,
      gateway: 'DUITKU',
      gatewayRef: inquiry.reference,
      paymentMethod: input.paymentMethod,
      amountIdr: totalIdr,
      status: 'PENDING',
      paymentUrl: inquiry.paymentUrl,
      qrString: inquiry.qrString,
      vaNumber: inquiry.vaNumber,
      expiresAt: paymentExpiresAt,
    });

    await tx.insert(shipments).values({
      orderId: orderRow.id,
      courier: 'jnt',
      serviceCode: chosenService.service,
      weightGrams: parcel.actualWeightG,
      volumetricWeightGrams: parcel.volumetricWeightG,
      shippingCostIdr,
      status: 'PENDING',
    });

    if (cartRow) {
      await tx.delete(cartItems).where(eq(cartItems.cartId, cartRow.id));
    }

    await tx.insert(funnelEvents).values({
      event: 'checkout_started',
      sessionId: customer.id,
      userId: customer.id,
      refId: orderNumber,
    });

    return orderRow;
  });

  const mailer = deps.mailer !== undefined ? deps.mailer : getMailer();
  if (mailer) {
    try {
      await mailer.send(
        orderAwaitingPaymentEmail({
          to: customer.email,
          locale: input.locale,
          customerName: customer.name || resolvedAddress.recipientName,
          orderNumber,
          totalIdr,
          expiresAt: paymentExpiresAt,
          paymentUrl: `${appUrl}${orderPath}`,
          vaNumber: inquiry.vaNumber,
        }),
      );
    } catch (err) {
      console.warn('[orders] awaiting payment email failed:', err instanceof Error ? err.message : err);
    }
  }

  return getCustomerOrder(db, customer.id, createdOrder.orderNumber);
}

function extractClientIp(request: Request, allowLocalWebhook: boolean): string {
  const fwd = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (fwd) return fwd;
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return allowLocalWebhook ? '127.0.0.1' : '';
}

function isLoopbackIp(ip: string): boolean {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function formatShippingAddress(snapshot: unknown): string {
  if (!snapshot || typeof snapshot !== 'object') return '-';
  const a = snapshot as Record<string, unknown>;
  return [a.recipientName, a.phone, a.street, a.districtName, a.cityName, a.provinceName, a.postalCode]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(', ');
}

export async function buildOrderInvoiceData(db: Database, orderNumber: string) {
  const [order] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumber)).limit(1);
  if (!order || order.status === 'awaiting_payment' || order.status === 'cancelled') {
    return null;
  }

  const [[customer], items, [shipment]] = await Promise.all([
    db.select().from(userTable).where(eq(userTable.id, order.userId)).limit(1),
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db.select().from(shipments).where(eq(shipments.orderId, order.id)).limit(1),
  ]);

  const pdfBytes = await generateInvoicePdf({
    orderNumber: order.orderNumber,
    paidAt: order.paidAt ?? order.createdAt,
    customerName: customer?.name ?? 'Pelanggan Taktils',
    customerEmail: customer?.email ?? '',
    shippingAddress: formatShippingAddress(order.shippingAddressSnapshotJson),
    shippingService: `J&T ${shipment?.serviceCode ?? 'EZ'}`,
    items: items.map((item) => {
      const snap = (item.pricingSnapshotJson ?? {}) as Record<string, unknown>;
      const spec = [snap.materialName, snap.presetName, snap.filamentName]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .join(' · ');
      return {
        title: item.title,
        spec: spec || '3D Print FDM',
        quantity: item.quantity,
        unitPriceIdr: item.lockedUnitPriceIdr,
        lineTotalIdr: item.lockedLineTotalIdr,
      };
    }),
    subtotalIdr: order.subtotalIdr,
    shippingCostIdr: order.shippingCostIdr,
    totalIdr: order.totalIdr,
  });

  return { order, customer, pdfBytes };
}

/**
 * A signed success callback for an order that already expired or was cancelled: the customer
 * paid anyway. Recorded once (Duitku retries) so /admin/orders shows it and Saf can refund.
 */
async function flagPaidAfterCancel(
  db: Database,
  orderNumber: string,
  data: { amount: number; reference: string; paymentCode: string },
): Promise<void> {
  const [existing] = await db
    .select({ id: auditLogs.id })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.entityType, 'order'),
        eq(auditLogs.entityId, orderNumber),
        eq(auditLogs.action, 'order.paid_after_cancel'),
      ),
    )
    .limit(1);
  if (existing) return;
  await audit(db, {
    actorId: null,
    action: 'order.paid_after_cancel',
    entityType: 'order',
    entityId: orderNumber,
    payload: { amountIdr: data.amount, reference: data.reference, paymentCode: data.paymentCode },
  });
}

export async function processDuitkuWebhook(
  db: Database,
  request: Request,
  deps: OrderDeps & { clientIp?: string; locale?: OrderEmailLocale } = {},
): Promise<Response> {
  const runtime = deps.duitku ?? getDuitkuRuntime();
  const ip = deps.clientIp ?? extractClientIp(request, runtime.allowLocalWebhook);
  const ipAllowed = isDuitkuIp(ip, runtime.envName) || (runtime.allowLocalWebhook && isLoopbackIp(ip));
  if (!ipAllowed) {
    return Response.json({ reason: 'forbidden_ip' }, { status: 403 });
  }

  const rawBody = await request.text();
  const form = new URLSearchParams(rawBody);
  const verdict = verifyCallback(form, {
    merchantCode: runtime.merchantCode,
    apiKey: runtime.apiKey,
  });
  if (!verdict.ok) {
    return Response.json({ reason: verdict.reason }, { status: 400 });
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, verdict.data.merchantOrderId))
    .limit(1);
  if (!order) {
    return Response.json({ reason: 'not_found' }, { status: 404 });
  }

  if (order.status !== 'awaiting_payment') {
    if (order.status === 'cancelled' && verdict.data.resultCode === '00') {
      await flagPaidAfterCancel(db, order.orderNumber, verdict.data);
    }
    return Response.json({ ok: true, idempotent: true });
  }

  if (verdict.data.amount !== order.totalIdr) {
    return Response.json({ reason: 'amount_mismatch' }, { status: 400 });
  }

  if (verdict.data.resultCode !== '00') {
    await db.update(payments).set({ rawWebhookJson: verdict.data.raw }).where(eq(payments.orderId, order.id));
    return Response.json({ ok: true, resultCode: verdict.data.resultCode });
  }

  const txStatus = await runtime.checkStatus(order.orderNumber);
  const amountMatches = txStatus.amount === order.totalIdr || (runtime.isSimulator && txStatus.amount === 0);
  if (txStatus.statusCode !== '00' || !amountMatches) {
    return Response.json({ reason: 'status_verification_failed' }, { status: 400 });
  }

  const next = transition(order.status, 'pay');
  const paidAt = new Date();
  let finalStatus: OrderStatus = next.status;

  await db.transaction(async (tx) => {
    await tx.update(orders).set({ status: next.status, paidAt }).where(eq(orders.id, order.id));

    await tx
      .update(payments)
      .set({
        status: 'PAID',
        paidAt,
        rawWebhookJson: verdict.data.raw,
        gatewayRef: verdict.data.reference || undefined,
      })
      .where(eq(payments.orderId, order.id));

    await createProductionJobsForOrder(tx, order.id, order.estimatedCompletionAt ?? paidAt);

    await tx.insert(funnelEvents).values({
      event: 'order_paid',
      sessionId: order.userId,
      userId: order.userId,
      refId: order.orderNumber,
    });

    await tx.insert(auditLogs).values({
      actorId: order.userId,
      action: 'order.paid',
      entityType: 'order',
      entityId: order.orderNumber,
      payloadJson: {
        amountIdr: order.totalIdr,
        reference: verdict.data.reference,
        paymentCode: verdict.data.paymentCode,
      },
    });

    // Paid → Antre once jobs exist; nothing goes further until Saf starts a print (M9-Q1).
    finalStatus = await syncOrderProgress(tx, order.id, null);
  });

  const mailer = deps.mailer !== undefined ? deps.mailer : getMailer();
  if (mailer) {
    try {
      const invoiceBundle = await buildOrderInvoiceData(db, order.orderNumber);
      if (invoiceBundle?.customer?.email) {
        const appUrl = deps.appUrl ?? process.env.APP_URL ?? 'http://localhost:3000';
        const locale = deps.locale ?? 'id';
        const orderUrl = `${appUrl}${getPathname({
          locale: locale === 'en' ? 'en' : 'id',
          href: { pathname: '/pesanan/[orderNumber]', params: { orderNumber: order.orderNumber } },
        })}`;
        const etaDate = (order.estimatedCompletionAt ?? paidAt).toISOString().slice(0, 10);
        await mailer.send(
          orderPaidEmail({
            to: invoiceBundle.customer.email,
            locale,
            customerName: invoiceBundle.customer.name || 'Pelanggan Taktils',
            orderNumber: order.orderNumber,
            totalIdr: order.totalIdr,
            estimatedShipDate: etaDate,
            orderUrl,
            invoicePdf: invoiceBundle.pdfBytes,
          }),
        );
      }
    } catch (err) {
      console.warn('[orders] paid confirmation email failed:', err instanceof Error ? err.message : err);
    }
  }

  return Response.json({ ok: true, status: finalStatus });
}

/**
 * The customer-safe slice of a shipment (M10-Q6): the courier's last status line only. The full
 * timeline and check times (trackingHistoryJson, trackingChangedAt, trackingCheckedAt) stay in the admin.
 */
function customerShipment(row: typeof shipments.$inferSelect | undefined) {
  if (!row) return null;
  return {
    id: row.id,
    courier: row.courier,
    serviceCode: row.serviceCode,
    weightGrams: row.weightGrams,
    volumetricWeightGrams: row.volumetricWeightGrams,
    shippingCostIdr: row.shippingCostIdr,
    awbNumber: row.awbNumber,
    status: row.status,
    trackingStatus: row.trackingStatus,
  };
}

export async function listCustomerOrders(db: Database, userId: string) {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt));

  if (rows.length === 0) return [];

  const orderIds = rows.map((r) => r.id);
  const [itemRows, paymentRows, shipmentRows] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
    db.select().from(payments).where(inArray(payments.orderId, orderIds)),
    db.select().from(shipments).where(inArray(shipments.orderId, orderIds)),
  ]);

  return rows.map((order) => ({
    ...order,
    items: itemRows.filter((i) => i.orderId === order.id),
    payment: paymentRows.find((p) => p.orderId === order.id) ?? null,
    shipment: customerShipment(shipmentRows.find((s) => s.orderId === order.id)),
  }));
}

export async function getCustomerOrder(db: Database, userId: string, orderNumber: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.userId, userId), eq(orders.orderNumber, orderNumber)))
    .limit(1);
  if (!order) return null;

  const [items, [payment], [shipment]] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db.select().from(payments).where(eq(payments.orderId, order.id)).limit(1),
    db.select().from(shipments).where(eq(shipments.orderId, order.id)).limit(1),
  ]);

  return {
    ...order,
    items,
    payment: payment ?? null,
    shipment: customerShipment(shipment),
  };
}

export async function buildCustomerInvoicePdf(
  db: Database,
  userId: string,
  orderNumber: string,
): Promise<Uint8Array | null> {
  const bundle = await buildOrderInvoiceData(db, orderNumber);
  if (!bundle || bundle.order.userId !== userId) return null;
  return bundle.pdfBytes;
}
