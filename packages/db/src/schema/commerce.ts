import { ORDER_STATUSES } from '@plastix/core';
import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth.ts';
import { catalogItems } from './catalog.ts';
import { assessments, modelFiles, sliceResults } from './models.ts';
import { filaments, printers, qualityPresets } from './production.ts';

export const orderItemTypeEnum = pgEnum('order_item_type', ['UPLOAD_PRINT', 'LIBRARY_PRINT', 'DIGITAL']);

export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);

export const paymentStatusEnum = pgEnum('payment_status', [
  'PENDING',
  'PAID',
  'FAILED',
  'EXPIRED',
  'REFUNDED',
]);

export const productionJobStatusEnum = pgEnum('production_job_status', [
  'QUEUED',
  'PRINTING',
  'QC',
  'COMPLETED',
  'FAILED',
]);

export const pricingConfigs = pgTable('pricing_configs', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  wasteAndRiskPct: doublePrecision('waste_and_risk_pct').notNull(),
  /** Uniform payment-gateway reserve (Q23), never shown as a fee. */
  paymentFeeReservePct: doublePrecision('payment_fee_reserve_pct').default(0).notNull(),
  machineRatePerHourIdr: integer('machine_rate_per_hour_idr').notNull(),
  postProcessingPerUnitIdr: integer('post_processing_per_unit_idr').notNull(),
  setupFeePerLineIdr: integer('setup_fee_per_line_idr').notNull(),
  minLinePriceIdr: integer('min_line_price_idr').notNull(),
  roundingStepIdr: integer('rounding_step_idr').default(100).notNull(),
  quoteValidityDays: integer('quote_validity_days').default(7).notNull(),
  packagingWeightG: integer('packaging_weight_g').default(100).notNull(),
  packagingPaddingMm: integer('packaging_padding_mm').default(20).notNull(),
  isConfigured: boolean('is_configured').default(false).notNull(),
  effectiveFrom: timestamp('effective_from').defaultNow().notNull(),
  createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
});

export const carts = pgTable('carts', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  userId: text('user_id')
    .unique()
    .references(() => user.id, { onDelete: 'cascade' }),
  guestToken: text('guest_token').unique(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    itemType: orderItemTypeEnum('item_type').notNull(),
    modelFileId: uuid('model_file_id')
      .notNull()
      .references(() => modelFiles.id, { onDelete: 'cascade' }),
    catalogItemId: uuid('catalog_item_id').references(() => catalogItems.id, {
      onDelete: 'set null',
    }),
    assessmentId: uuid('assessment_id').references(() => assessments.id, {
      onDelete: 'set null',
    }),
    sliceResultId: uuid('slice_result_id').references(() => sliceResults.id, {
      onDelete: 'set null',
    }),
    filamentId: uuid('filament_id').references(() => filaments.id, {
      onDelete: 'set null',
    }),
    /** AMS slot → filament id, 1–4 entries (multi-colour only for PLA/PETG). */
    slotFilamentIds: jsonb('slot_filament_ids').$type<string[]>().default([]).notNull(),
    presetId: uuid('preset_id').references(() => qualityPresets.id, {
      onDelete: 'set null',
    }),
    quantity: integer('quantity').default(1).notNull(),
    scaleFactor: doublePrecision('scale_factor').default(1.0).notNull(),
    quoteExpiresAt: timestamp('quote_expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('cart_items_cart_idx').on(table.cartId)],
);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    orderNumber: text('order_number').notNull().unique(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    status: orderStatusEnum('status').default('awaiting_payment').notNull(),
    subtotalIdr: integer('subtotal_idr').notNull(),
    shippingCostIdr: integer('shipping_cost_idr').default(0).notNull(),
    totalIdr: integer('total_idr').notNull(),
    shippingAddressSnapshotJson: jsonb('shipping_address_snapshot_json').notNull(),
    estimatedCompletionAt: timestamp('estimated_completion_at'),
    paymentExpiresAt: timestamp('payment_expires_at').notNull(),
    customerNotes: text('customer_notes'),
    paidAt: timestamp('paid_at'),
    /** Set once when the order enters a closed status (completed or cancelled); drives retention. */
    closedAt: timestamp('closed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('orders_user_idx').on(table.userId), index('orders_status_idx').on(table.status)],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    itemType: orderItemTypeEnum('item_type').notNull(),
    title: text('title').notNull(),
    modelFileId: uuid('model_file_id').references(() => modelFiles.id, {
      onDelete: 'set null',
    }),
    catalogItemId: uuid('catalog_item_id').references(() => catalogItems.id, {
      onDelete: 'set null',
    }),
    sliceResultId: uuid('slice_result_id').references(() => sliceResults.id, {
      onDelete: 'set null',
    }),
    filamentId: uuid('filament_id').references(() => filaments.id, {
      onDelete: 'set null',
    }),
    presetId: uuid('preset_id').references(() => qualityPresets.id, {
      onDelete: 'set null',
    }),
    nozzleDiameterMm: doublePrecision('nozzle_diameter_mm'),
    quantity: integer('quantity').default(1).notNull(),
    estimatedWeightG: doublePrecision('estimated_weight_g').default(0).notNull(),
    estimatedTimeSeconds: integer('estimated_time_seconds').default(0).notNull(),
    lockedUnitPriceIdr: integer('locked_unit_price_idr').notNull(),
    lockedLineTotalIdr: integer('locked_line_total_idr').notNull(),
    pricingSnapshotJson: jsonb('pricing_snapshot_json').notNull(),
    isPriceOverridden: boolean('is_price_overridden').default(false).notNull(),
  },
  (table) => [index('order_items_order_idx').on(table.orderId)],
);

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    gateway: text('gateway').default('DUITKU').notNull(),
    gatewayRef: text('gateway_ref'),
    paymentMethod: text('payment_method'),
    amountIdr: integer('amount_idr').notNull(),
    status: paymentStatusEnum('status').default('PENDING').notNull(),
    paymentUrl: text('payment_url'),
    qrString: text('qr_string'),
    vaNumber: text('va_number'),
    rawWebhookJson: jsonb('raw_webhook_json'),
    paidAt: timestamp('paid_at'),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('payments_order_idx').on(table.orderId),
    index('payments_gateway_ref_idx').on(table.gatewayRef),
  ],
);

export const shipments = pgTable('shipments', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .unique()
    .references(() => orders.id, { onDelete: 'cascade' }),
  courier: text('courier').default('jnt').notNull(),
  serviceCode: text('service_code'),
  weightGrams: integer('weight_grams').notNull(),
  volumetricWeightGrams: integer('volumetric_weight_grams').default(0).notNull(),
  shippingCostIdr: integer('shipping_cost_idr').notNull(),
  awbNumber: text('awb_number'),
  status: text('status').default('PENDING').notNull(),
  trackingHistoryJson: jsonb('tracking_history_json')
    .$type<Array<{ at: string; description: string; city: string }>>()
    .default([])
    .notNull(),
  /** Latest courier status text, set by the tracking poller. */
  trackingStatus: text('tracking_status'),
  trackingCheckedAt: timestamp('tracking_checked_at'),
  trackingChangedAt: timestamp('tracking_changed_at'),
  shippedAt: timestamp('shipped_at'),
  deliveredAt: timestamp('delivered_at'),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const productionJobs = pgTable(
  'production_jobs',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    printerId: uuid('printer_id')
      .notNull()
      .references(() => printers.id, { onDelete: 'restrict' }),
    nozzleDiameterMm: doublePrecision('nozzle_diameter_mm').notNull(),
    filamentId: uuid('filament_id').references(() => filaments.id, {
      onDelete: 'set null',
    }),
    sliceResultId: uuid('slice_result_id').references(() => sliceResults.id, {
      onDelete: 'set null',
    }),
    gcodeStorageKey: text('gcode_storage_key'),
    status: productionJobStatusEnum('status').default('QUEUED').notNull(),
    attemptNumber: integer('attempt_number').default(1).notNull(),
    priorityDueAt: timestamp('priority_due_at').notNull(),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
    actualWeightG: doublePrecision('actual_weight_g'),
    actualTimeSeconds: integer('actual_time_seconds'),
    failureReason: text('failure_reason'),
    /** Saf re-sliced in Bambu Studio on the PC and typed its estimate (M9-Q2). */
    reslicedOnPc: boolean('resliced_on_pc').default(false).notNull(),
    pcEstWeightG: doublePrecision('pc_est_weight_g'),
    pcEstTimeSeconds: integer('pc_est_time_seconds'),
    /** Filament id → grams this job holds back; released when the job ends (M9-Q3). */
    reservedGramsJson: jsonb('reserved_grams_json').$type<Record<string, number>>().default({}).notNull(),
    /** Grams lost on a failed attempt, deducted from stock with the actual weight. */
    wastedWeightG: doublePrecision('wasted_weight_g'),
    notes: text('notes'),
    operatorId: text('operator_id').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('production_jobs_status_idx').on(table.status),
    index('production_jobs_nozzle_idx').on(table.nozzleDiameterMm),
  ],
);

export const digitalDownloads = pgTable('digital_downloads', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  orderItemId: uuid('order_item_id')
    .notNull()
    .references(() => orderItems.id, { onDelete: 'cascade' }),
  fileVersion: text('file_version').default('1.0').notNull(),
  token: text('token').notNull().unique(),
  downloadCount: integer('download_count').default(0).notNull(),
  maxDownloads: integer('max_downloads').default(5).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    actorId: text('actor_id').references(() => user.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    payloadJson: jsonb('payload_json').default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_entity_idx').on(table.entityType, table.entityId)],
);

/** Manual refunds recorded by the owner (Q17): Duitku QRIS/VA refunds are not automatic. */
export const refunds = pgTable('refunds', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  amountIdr: integer('amount_idr').notNull(),
  /** Shown to the customer in the refund email. */
  reason: text('reason').default('').notNull(),
  /** Internal note for staff. */
  note: text('note').notNull(),
  /** Bank transfer reference, when the bank gives one. */
  transferReference: text('transfer_reference'),
  proofStorageKey: text('proof_storage_key'),
  refundedAt: timestamp('refunded_at').defaultNow().notNull(),
  createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
});

export const funnelEventEnum = pgEnum('funnel_event', [
  'quote_created',
  'cart_added',
  'checkout_started',
  'order_paid',
  'visit',
  'upload_created',
]);

/** First-party funnel (Q26, M9-Q7): visit → paid, no third-party tracker. */
export const funnelEvents = pgTable(
  'funnel_events',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    event: funnelEventEnum('event').notNull(),
    sessionId: text('session_id').notNull(),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    refId: text('ref_id'),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
  },
  (table) => [index('funnel_events_event_time_idx').on(table.event, table.occurredAt)],
);

/** Single-row operational settings: capacity for ETA (Q16) and soft-launch gate (Q27). */
export const shopSettings = pgTable('shop_settings', {
  id: integer('id').default(1).primaryKey(),
  printHoursPerDay: doublePrecision('print_hours_per_day').default(12).notNull(),
  /** 0 = Sunday … 6 = Saturday */
  workDays: jsonb('work_days').$type<number[]>().default([1, 2, 3, 4, 5, 6]).notNull(),
  /** `YYYY-MM-DD` (Jakarta) */
  holidays: jsonb('holidays').$type<string[]>().default([]).notNull(),
  dailyOrderCap: integer('daily_order_cap'),
  softLaunch: boolean('soft_launch').default(true).notNull(),
  checkoutAllowlist: jsonb('checkout_allowlist').$type<string[]>().default([]).notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});
