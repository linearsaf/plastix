import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const printerStatusEnum = pgEnum('printer_status', ['ACTIVE', 'MAINTENANCE', 'INACTIVE']);

export const printers = pgTable('printers', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  model: text('model').notNull(),
  buildXMm: integer('build_x_mm').default(256).notNull(),
  buildYMm: integer('build_y_mm').default(256).notNull(),
  buildZMm: integer('build_z_mm').default(256).notNull(),
  safetyMarginMm: integer('safety_margin_mm').default(6).notNull(),
  supportedMaterials: text('supported_materials')
    .array()
    .notNull()
    .default(sql`ARRAY['PLA','PETG','ABS','ASA','TPU']::text[]`),
  hasEnclosure: boolean('has_enclosure').default(true).notNull(),
  status: printerStatusEnum('status').default('ACTIVE').notNull(),
  timeCorrectionFactor: doublePrecision('time_correction_factor').default(1.0).notNull(),
  dailyOrderCap: integer('daily_order_cap').default(20).notNull(),
  dailyOperatingHours: integer('daily_operating_hours').default(16).notNull(),
  qcBufferHours: integer('qc_buffer_hours').default(12).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const printerNozzles = pgTable(
  'printer_nozzles',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    printerId: uuid('printer_id')
      .notNull()
      .references(() => printers.id, { onDelete: 'cascade' }),
    diameterMm: doublePrecision('diameter_mm').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    machineProfileKey: text('machine_profile_key'),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex('printer_nozzles_printer_diameter_uidx').on(table.printerId, table.diameterMm)],
);

export const filamentFinishEnum = pgEnum('filament_finish', ['matte', 'silk', 'metallic']);

export const materials = pgTable('materials', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  requiresEnclosure: boolean('requires_enclosure').default(false).notNull(),
  /** AMS multi-colour allowed (PLA, PETG only — Saf 27 Nov). */
  supportsMultiColor: boolean('supports_multi_color').default(false).notNull(),
  operationalNotes: text('operational_notes'),
  isActive: boolean('is_active').default(true).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const filaments = pgTable(
  'filaments',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'restrict' }),
    /** Stable id shared with the web configurator, e.g. `pla-hijau`. */
    slug: text('slug').notNull().unique(),
    brand: text('brand').notNull(),
    colorName: text('color_name').notNull(),
    colorHex: text('color_hex').notNull(),
    finish: filamentFinishEnum('finish').default('matte').notNull(),
    /** See-through plastic (PETG Bening): the viewer draws it translucent. */
    translucent: boolean('translucent').default(false).notNull(),
    pricePerKgIdr: integer('price_per_kg_idr').notNull(),
    densityGCm3: doublePrecision('density_g_cm3').default(1.24).notNull(),
    stockGrams: integer('stock_grams').default(0).notNull(),
    reservedGrams: integer('reserved_grams').default(0).notNull(),
    minThresholdGrams: integer('min_threshold_grams').default(200).notNull(),
    filamentProfileKey: text('filament_profile_key'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('filaments_material_id_idx').on(table.materialId)],
);

export const qualityPresets = pgTable('quality_presets', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  nozzleDiameterMm: doublePrecision('nozzle_diameter_mm').notNull(),
  layerHeightMm: doublePrecision('layer_height_mm').notNull(),
  infillPercent: integer('infill_percent').default(15).notNull(),
  processProfileKey: text('process_profile_key'),
  isDefault: boolean('is_default').default(false).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
});
