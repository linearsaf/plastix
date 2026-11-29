import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth.ts';
import { materials, printerNozzles, printers, qualityPresets } from './production.ts';

export const modelFormatEnum = pgEnum('model_format', ['stl', '3mf', 'obj']);
export const modelSourceTypeEnum = pgEnum('model_source_type', ['UPLOAD', 'CATALOG']);
export const assessmentStatusEnum = pgEnum('assessment_status', ['PASS', 'WARN', 'MANUAL_REVIEW', 'REJECT']);

export const modelFiles = pgTable(
  'model_files',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    parentFileId: uuid('parent_file_id').references((): AnyPgColumn => modelFiles.id, {
      onDelete: 'set null',
    }),
    ownerId: text('owner_id').references(() => user.id, { onDelete: 'set null' }),
    guestToken: text('guest_token'),
    originalFilename: text('original_filename').notNull(),
    sha256: text('sha256').notNull(),
    format: modelFormatEnum('format').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    storageKey: text('storage_key').notNull(),
    previewStorageKey: text('preview_storage_key'),
    dimXMm: doublePrecision('dim_x_mm'),
    dimYMm: doublePrecision('dim_y_mm'),
    dimZMm: doublePrecision('dim_z_mm'),
    volumeCm3: doublePrecision('volume_cm3'),
    faceCount: integer('face_count'),
    isRepaired: boolean('is_repaired').default(false).notNull(),
    sourceType: modelSourceTypeEnum('source_type').default('UPLOAD').notNull(),
    expiresAt: timestamp('expires_at'),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('model_files_owner_idx').on(table.ownerId),
    index('model_files_guest_idx').on(table.guestToken),
    index('model_files_sha256_idx').on(table.sha256),
    index('model_files_expires_idx').on(table.expiresAt),
  ],
);

export const assessments = pgTable(
  'assessments',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    modelFileId: uuid('model_file_id')
      .notNull()
      .references(() => modelFiles.id, { onDelete: 'cascade' }),
    printerId: uuid('printer_id')
      .notNull()
      .references(() => printers.id, { onDelete: 'restrict' }),
    nozzleDiameterMm: doublePrecision('nozzle_diameter_mm').notNull(),
    materialCode: text('material_code').notNull(),
    scaleFactor: doublePrecision('scale_factor').default(1.0).notNull(),
    status: assessmentStatusEnum('status').notNull(),
    checksJson: jsonb('checks_json').notNull(),
    reviewedBy: text('reviewed_by').references(() => user.id, { onDelete: 'set null' }),
    /** Unit price set when approving a manual-review item (M9-Q4). */
    overridePriceIdr: integer('override_price_idr'),
    /** Reviewer's estimate for one unit: drives ETA, stock reservation and calibration. */
    overrideWeightG: doublePrecision('override_weight_g'),
    overrideTimeSeconds: integer('override_time_seconds'),
    /** The override price follows the quote validity window from approval. */
    overrideExpiresAt: timestamp('override_expires_at'),
    /** Shown to the customer when the item is rejected. */
    rejectionReason: text('rejection_reason'),
    reviewNotes: text('review_notes'),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('assessments_model_file_idx').on(table.modelFileId),
    index('assessments_status_idx').on(table.status),
  ],
);

export const sliceResults = pgTable(
  'slice_results',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    modelFileId: uuid('model_file_id')
      .notNull()
      .references(() => modelFiles.id, { onDelete: 'cascade' }),
    printerId: uuid('printer_id')
      .notNull()
      .references(() => printers.id, { onDelete: 'restrict' }),
    nozzleId: uuid('nozzle_id')
      .notNull()
      .references(() => printerNozzles.id, { onDelete: 'restrict' }),
    presetId: uuid('preset_id')
      .notNull()
      .references(() => qualityPresets.id, { onDelete: 'restrict' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'restrict' }),
    scaleFactorBp: integer('scale_factor_bp').default(10000).notNull(),
    orientationHash: text('orientation_hash').default('auto').notNull(),
    /** Slicer profile version; a profile change invalidates cached results. */
    profileVersion: text('profile_version').default('stock').notNull(),
    slotCount: integer('slot_count').default(1).notNull(),
    /** Per-slot filament weight in grams (length = slotCount; empty for legacy single-slot rows). */
    slotWeightsJson: jsonb('slot_weights_json').$type<number[]>().default([]).notNull(),
    filamentWeightG: doublePrecision('filament_weight_g').notNull(),
    printTimeSeconds: integer('print_time_seconds').notNull(),
    filamentMeters: doublePrecision('filament_meters').default(0).notNull(),
    layerCount: integer('layer_count').default(0).notNull(),
    supportRequired: boolean('support_required').default(false).notNull(),
    outputStorageKey: text('output_storage_key'),
    /** Set when the retention job deleted the G-code at `outputStorageKey`. */
    gcodePurgedAt: timestamp('gcode_purged_at'),
    slicerWarningsJson: jsonb('slicer_warnings_json').default([]).notNull(),
    /** One entry per printed part (multi-object 3MF); weight and time above are the sums. */
    partsJson: jsonb('parts_json')
      .$type<
        Array<{
          partIndex: number;
          weightG: number;
          printTimeSeconds: number;
          layerCount: number;
          outputStorageKey: string;
        }>
      >()
      .default([])
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('slice_results_cache_key_uidx').on(
      table.modelFileId,
      table.printerId,
      table.nozzleId,
      table.presetId,
      table.materialId,
      table.scaleFactorBp,
      table.orientationHash,
      table.profileVersion,
    ),
  ],
);
