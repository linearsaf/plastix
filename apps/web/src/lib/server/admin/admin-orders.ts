import {
  isFullyRefunded,
  isTrackingStale,
  type ManualStep,
  manualStepsFor,
  normalizeAwb,
  ORDER_STATUSES,
  type OrderStatus,
  refundableIdr,
  type TrackingEvent,
  transition,
  validateRefund,
} from '@plastix/core';
import {
  auditLogs,
  type Database,
  filaments,
  orderItems,
  orders,
  payments,
  productionJobs,
  qualityPresets,
  refunds,
  shipments,
  user,
} from '@plastix/db';
import {
  type Mailer,
  type OrderEmailLocale,
  orderCancelledEmail,
  orderCompletedEmail,
  orderRefundedEmail,
  orderShippedEmail,
} from '@plastix/mail';
import { and, count, desc, eq, ilike, inArray, or, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import { getPathname } from '@/i18n/navigation.ts';
import { audit } from './audit.ts';
import { releaseJobReservation } from './production-sync.ts';

export class AdminOrderError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 422) {
    super(code);
    this.name = 'AdminOrderError';
    this.code = code;
    this.status = status;
  }
}

export type AdminOrderDeps = {
  mailer: Mailer | null;
  appUrl: string;
  /** Orders do not store the shopper's language yet; emails default to Indonesian. */
  locale?: OrderEmailLocale;
  now?: Date;
};

/** Paid and not yet finished: what the shop floor works on. */
export const ACTIVE_STATUSES = ['paid', 'queued', 'printing', 'qc', 'packed', 'shipped'] as const;

export const listQuerySchema = z.object({
  status: z.enum([...ORDER_STATUSES, 'active']).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type AdminOrderListQuery = z.input<typeof listQuerySchema>;

const PAGE_SIZE = 20;

export async function listAdminOrders(db: Database, query: AdminOrderListQuery = {}, now: Date = new Date()) {
  const { status, q, page } = listQuerySchema.parse(query);
  const filters = [];
  if (status === 'active') filters.push(inArray(orders.status, [...ACTIVE_STATUSES]));
  else if (status) filters.push(eq(orders.status, status));
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    filters.push(or(ilike(orders.orderNumber, like), ilike(user.email, like), ilike(user.name, like)));
  }
  const where = filters.length > 0 ? and(...filters) : undefined;

  const [rows, [totalRow]] = await Promise.all([
    db
      .select({
        orderNumber: orders.orderNumber,
        status: orders.status,
        totalIdr: orders.totalIdr,
        createdAt: orders.createdAt,
        paidAt: orders.paidAt,
        estimatedCompletionAt: orders.estimatedCompletionAt,
        customerName: user.name,
        customerEmail: user.email,
        awbNumber: shipments.awbNumber,
        shippedAt: shipments.shippedAt,
        trackingChangedAt: shipments.trackingChangedAt,
        itemCount: sql<number>`(select count(*)::int from ${orderItems} where ${orderItems.orderId} = ${orders.id})`,
      })
      .from(orders)
      .innerJoin(user, eq(user.id, orders.userId))
      .leftJoin(shipments, eq(shipments.orderId, orders.id))
      .where(where)
      .orderBy(desc(orders.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(orders).innerJoin(user, eq(user.id, orders.userId)).where(where),
  ]);
  const items = rows.map(({ shippedAt, trackingChangedAt, ...row }) => ({
    ...row,
    // Only a parcel still on the road can be stuck.
    trackingStale: row.status === 'shipped' && isTrackingStale({ shippedAt, trackingChangedAt, now }),
  }));
  return { items, total: totalRow?.n ?? 0, page, pageSize: PAGE_SIZE };
}

const slotIdsOf = (snapshot: unknown): string[] => {
  const ids = (snapshot as { slotFilamentIds?: unknown } | null)?.slotFilamentIds;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
};

export async function getAdminOrder(db: Database, orderNumber: string, now: Date = new Date()) {
  const [row] = await db
    .select({ order: orders, customerName: user.name, customerEmail: user.email })
    .from(orders)
    .innerJoin(user, eq(user.id, orders.userId))
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!row) return null;
  const { order } = row;

  const [items, [payment], [shipment], jobs, refundRows, history] = await Promise.all([
    db
      .select({ item: orderItems, presetName: qualityPresets.name })
      .from(orderItems)
      .leftJoin(qualityPresets, eq(qualityPresets.id, orderItems.presetId))
      .where(eq(orderItems.orderId, order.id)),
    db
      .select()
      .from(payments)
      .where(eq(payments.orderId, order.id))
      .orderBy(desc(payments.createdAt))
      .limit(1),
    db.select().from(shipments).where(eq(shipments.orderId, order.id)).limit(1),
    db
      .select({ job: productionJobs })
      .from(productionJobs)
      .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
      .where(eq(orderItems.orderId, order.id))
      .orderBy(productionJobs.createdAt),
    db.select().from(refunds).where(eq(refunds.orderId, order.id)).orderBy(refunds.refundedAt),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        actorId: auditLogs.actorId,
        payload: auditLogs.payloadJson,
        at: auditLogs.createdAt,
      })
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, 'order'), eq(auditLogs.entityId, order.orderNumber)))
      // Rows written in one transaction share a timestamp; uuidv7 ids keep their order.
      .orderBy(auditLogs.createdAt, auditLogs.id),
  ]);

  const filamentIds = new Set<string>();
  for (const { item } of items) {
    if (item.filamentId) filamentIds.add(item.filamentId);
    for (const id of slotIdsOf(item.pricingSnapshotJson)) filamentIds.add(id);
  }
  const fils =
    filamentIds.size > 0
      ? await db
          .select({
            id: filaments.id,
            colorName: filaments.colorName,
            colorHex: filaments.colorHex,
            brand: filaments.brand,
          })
          .from(filaments)
          .where(inArray(filaments.id, [...filamentIds]))
      : [];
  const filamentById = new Map(fils.map((f) => [f.id, f]));

  const refundedIdr = refundRows.reduce((s, r) => s + r.amountIdr, 0);
  const paid = order.paidAt !== null;
  return {
    order,
    customer: { name: row.customerName, email: row.customerEmail },
    items: items.map(({ item, presetName }) => {
      const slots = slotIdsOf(item.pricingSnapshotJson);
      const ids = slots.length > 0 ? slots : item.filamentId ? [item.filamentId] : [];
      return {
        ...item,
        presetName,
        slots: ids.map((filamentId, i) => ({
          slot: i + 1,
          filamentId,
          filament: filamentById.get(filamentId) ?? null,
        })),
      };
    }),
    payment: payment ?? null,
    shipment: shipment
      ? {
          ...shipment,
          trackingHistory: shipment.trackingHistoryJson as TrackingEvent[],
          trackingStale:
            order.status === 'shipped' &&
            isTrackingStale({
              shippedAt: shipment.shippedAt,
              trackingChangedAt: shipment.trackingChangedAt,
              now,
            }),
        }
      : null,
    jobs: jobs.map((j) => j.job),
    refunds: refundRows,
    refundedIdr,
    refundableIdr: paid ? refundableIdr(order.totalIdr, refundedIdr) : 0,
    paidAfterCancel: history.some((h) => h.action === 'order.paid_after_cancel'),
    manualSteps: manualStepsFor(order.status),
    history,
  };
}

export type AdminOrderDetail = NonNullable<Awaited<ReturnType<typeof getAdminOrder>>>;

async function loadForUpdate(tx: Parameters<Parameters<Database['transaction']>[0]>[0], orderNumber: string) {
  const [order] = await tx.select().from(orders).where(eq(orders.orderNumber, orderNumber)).for('update');
  if (!order) throw new AdminOrderError('not_found', 404);
  return order;
}

async function customerOf(db: Database, userId: string) {
  const [u] = await db
    .select({ name: user.name, email: user.email, anonymizedAt: user.anonymizedAt })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return u && !u.anonymizedAt ? u : null;
}

const orderUrl = (deps: AdminOrderDeps, orderNumber: string) =>
  `${deps.appUrl}${getPathname({ locale: deps.locale === 'en' ? 'en' : 'id', href: { pathname: '/pesanan/[orderNumber]', params: { orderNumber } } })}`;

async function sendSafely(deps: AdminOrderDeps, build: () => Parameters<Mailer['send']>[0] | null) {
  if (!deps.mailer) return;
  const msg = build();
  if (!msg) return;
  try {
    await deps.mailer.send(msg);
  } catch (err) {
    console.warn('[admin-orders] email failed:', err instanceof Error ? err.message : err);
  }
}

export const stepSchema = z.object({
  step: z.enum(['qc_pass', 'ship', 'complete']),
  awb: z.string().max(40).optional(),
});

/** Staff-driven steps after printing (M9-Q1): QC → Dikemas → Dikirim (resi J&T) → Selesai. */
export async function advanceOrder(
  db: Database,
  actorId: string,
  orderNumber: string,
  input: z.input<typeof stepSchema>,
  deps: AdminOrderDeps,
): Promise<OrderStatus> {
  const { step, awb: rawAwb } = stepSchema.parse(input);
  const awb = step === 'ship' ? normalizeAwb(rawAwb ?? '') : null;

  const result = await db.transaction(async (tx) => {
    const order = await loadForUpdate(tx, orderNumber);
    if (!manualStepsFor(order.status).includes(step as ManualStep))
      throw new AdminOrderError('step_not_allowed', 409);
    if (step === 'ship' && !awb) throw new AdminOrderError('awb_invalid');
    const to = transition(order.status, step).status;
    await tx
      .update(orders)
      .set({ status: to, ...(to === 'completed' ? { closedAt: deps.now ?? new Date() } : {}) })
      .where(eq(orders.id, order.id));
    if (step === 'ship' && awb) {
      await tx
        .update(shipments)
        .set({ awbNumber: awb, status: 'SHIPPED', shippedAt: deps.now ?? new Date() })
        .where(eq(shipments.orderId, order.id));
    }
    await audit(tx, {
      actorId,
      action: 'order.step',
      entityType: 'order',
      entityId: orderNumber,
      payload: { step, from: order.status, to, ...(awb ? { awb } : {}) },
    });
    return { order, to };
  });

  if (step === 'ship' && awb) {
    const customer = await customerOf(db, result.order.userId);
    const [shipment] = await db
      .select()
      .from(shipments)
      .where(eq(shipments.orderId, result.order.id))
      .limit(1);
    await sendSafely(deps, () =>
      customer
        ? orderShippedEmail({
            to: customer.email,
            locale: deps.locale ?? 'id',
            customerName: customer.name,
            orderNumber,
            orderUrl: orderUrl(deps, orderNumber),
            awbNumber: awb,
            serviceCode: shipment?.serviceCode ?? null,
          })
        : null,
    );
  }
  if (step === 'complete') {
    const customer = await customerOf(db, result.order.userId);
    await sendSafely(deps, () =>
      customer
        ? orderCompletedEmail({
            to: customer.email,
            locale: deps.locale ?? 'id',
            customerName: customer.name,
            orderNumber,
            orderUrl: orderUrl(deps, orderNumber),
          })
        : null,
    );
  }
  return result.to;
}

export const cancelSchema = z.object({ reason: z.string().max(500) });

/**
 * Cancels before printing starts (PRD §8: statuses 1–3). Queued jobs are dropped and their
 * filament released; a paid order then waits for a manual refund record.
 */
export async function cancelOrder(
  db: Database,
  actorId: string,
  orderNumber: string,
  input: z.input<typeof cancelSchema>,
  deps: AdminOrderDeps,
): Promise<{ refundRequired: boolean }> {
  const reason = cancelSchema.parse(input).reason.trim();
  if (reason === '') throw new AdminOrderError('reason_required');

  const result = await db.transaction(async (tx) => {
    const order = await loadForUpdate(tx, orderNumber);
    if (!manualStepsFor(order.status).includes('cancel')) throw new AdminOrderError('step_not_allowed', 409);
    const jobs = await tx
      .select({ id: productionJobs.id, status: productionJobs.status })
      .from(productionJobs)
      .innerJoin(orderItems, eq(orderItems.id, productionJobs.orderItemId))
      .where(eq(orderItems.orderId, order.id));
    if (jobs.some((j) => j.status !== 'QUEUED' && j.status !== 'FAILED')) {
      throw new AdminOrderError('step_not_allowed', 409);
    }
    for (const job of jobs) await releaseJobReservation(tx, job.id);
    if (jobs.length > 0) {
      await tx.delete(productionJobs).where(
        inArray(
          productionJobs.id,
          jobs.map((j) => j.id),
        ),
      );
    }
    const { status, refundRequired } = transition(order.status, 'cancel');
    await tx
      .update(orders)
      .set({ status, closedAt: deps.now ?? new Date() })
      .where(eq(orders.id, order.id));
    if (!refundRequired) {
      await tx
        .update(payments)
        .set({ status: 'FAILED' })
        .where(and(eq(payments.orderId, order.id), eq(payments.status, 'PENDING')));
    }
    await audit(tx, {
      actorId,
      action: 'order.cancel',
      entityType: 'order',
      entityId: orderNumber,
      payload: { from: order.status, reason, refundRequired, droppedJobs: jobs.length },
    });
    return { order, refundRequired };
  });

  const customer = await customerOf(db, result.order.userId);
  await sendSafely(deps, () =>
    customer
      ? orderCancelledEmail({
          to: customer.email,
          locale: deps.locale ?? 'id',
          customerName: customer.name,
          orderNumber,
          orderUrl: orderUrl(deps, orderNumber),
          reason,
          refundPending: result.refundRequired,
        })
      : null,
  );
  return { refundRequired: result.refundRequired };
}

export const refundSchema = z.object({
  amountIdr: z.number(),
  reason: z.string().max(500),
  transferDate: z.string().max(10),
  transferReference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(1000).optional(),
});

/** Records a bank transfer Saf already made (Q17); emails the customer. Owner only at the route. */
export async function recordRefund(
  db: Database,
  actorId: string,
  orderNumber: string,
  input: z.input<typeof refundSchema>,
  deps: AdminOrderDeps,
): Promise<{ refundedIdr: number; fullyRefunded: boolean }> {
  const data = refundSchema.parse(input);
  const now = deps.now ?? new Date();

  const result = await db.transaction(async (tx) => {
    const order = await loadForUpdate(tx, orderNumber);
    if (!order.paidAt) throw new AdminOrderError('not_paid', 409);
    const [row] = await tx
      .select({ total: sum(refunds.amountIdr) })
      .from(refunds)
      .where(eq(refunds.orderId, order.id));
    const before = Number(row?.total ?? 0);
    const verdict = validateRefund(
      { amountIdr: data.amountIdr, reason: data.reason, transferDate: data.transferDate },
      { paidTotalIdr: order.totalIdr, refundedSoFarIdr: before, now },
    );
    if (!verdict.ok) throw new AdminOrderError(verdict.errors[0] ?? 'invalid_request');

    await tx.insert(refunds).values({
      orderId: order.id,
      amountIdr: data.amountIdr,
      reason: data.reason.trim(),
      note: data.note ?? '',
      transferReference: data.transferReference ?? null,
      // Noon Jakarta keeps the calendar date stable in any time zone.
      refundedAt: new Date(`${data.transferDate}T05:00:00Z`),
      createdBy: actorId,
    });
    const after = before + data.amountIdr;
    const full = isFullyRefunded(order.totalIdr, after);
    if (full) {
      await tx.update(payments).set({ status: 'REFUNDED' }).where(eq(payments.orderId, order.id));
    }
    await audit(tx, {
      actorId,
      action: 'order.refund',
      entityType: 'order',
      entityId: orderNumber,
      payload: { amountIdr: data.amountIdr, transferDate: data.transferDate, fullyRefunded: full },
    });
    return { order, after, full };
  });

  const customer = await customerOf(db, result.order.userId);
  await sendSafely(deps, () =>
    customer
      ? orderRefundedEmail({
          to: customer.email,
          locale: deps.locale ?? 'id',
          customerName: customer.name,
          orderNumber,
          orderUrl: orderUrl(deps, orderNumber),
          amountIdr: data.amountIdr,
          transferDate: data.transferDate,
          reason: data.reason.trim(),
          fullyRefunded: result.full,
        })
      : null,
  );
  return { refundedIdr: result.after, fullyRefunded: result.full };
}

const TRACKING_REFRESH_THROTTLE_MS = 10 * 60_000;

/**
 * Asks the worker to re-check one parcel with J&T now. `tracking_checked_at` is stamped before the
 * job is queued so a double click (or two staff) falls inside the window and is refused.
 */
export async function refreshTracking(
  db: Database,
  actorId: string,
  orderNumber: string,
  deps: { trigger: (orderId: string) => Promise<void>; now?: Date },
): Promise<void> {
  const now = deps.now ?? new Date();
  const orderId = await db.transaction(async (tx) => {
    const order = await loadForUpdate(tx, orderNumber);
    const [shipment] = await tx.select().from(shipments).where(eq(shipments.orderId, order.id)).limit(1);
    if (order.status !== 'shipped' || !shipment?.awbNumber) throw new AdminOrderError('not_shipped', 409);
    if (
      shipment.trackingCheckedAt &&
      shipment.trackingCheckedAt.getTime() > now.getTime() - TRACKING_REFRESH_THROTTLE_MS
    ) {
      throw new AdminOrderError('tracking_throttled', 429);
    }
    await tx.update(shipments).set({ trackingCheckedAt: now }).where(eq(shipments.id, shipment.id));
    await audit(tx, {
      actorId,
      action: 'order.tracking_refresh',
      entityType: 'order',
      entityId: orderNumber,
      payload: { awb: shipment.awbNumber },
    });
    return order.id;
  });
  await deps.trigger(orderId);
}
