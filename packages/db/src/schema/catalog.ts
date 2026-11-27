import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { modelFiles } from './models.ts';

export const licenseTypeEnum = pgEnum('license_type', ['SAF_OWNED', 'CC0', 'CC_BY']);
export const assemblyTypeEnum = pgEnum('assembly_type', ['SINGLE_PART', 'MULTI_PART']);
export const catalogPurposeEnum = pgEnum('catalog_purpose', ['FUNCTIONAL', 'DECORATIVE']);
export const sizeClassEnum = pgEnum('size_class', ['S', 'M', 'L']);
export const designSourceEnum = pgEnum('design_source', ['SAF_OWNED', 'COMMUNITY']);
export const catalogStatusEnum = pgEnum('catalog_status', ['DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED']);

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    name: text('name').notNull(),
    /** English label; falls back to `name` (Q29). */
    nameEn: text('name_en'),
    slug: text('slug').notNull().unique(),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'restrict',
    }),
    sortOrder: integer('sort_order').default(0).notNull(),
    description: text('description'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('categories_parent_idx').on(table.parentId)],
);

export const tags = pgTable('tags', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
});

export const licenses = pgTable('licenses', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  type: licenseTypeEnum('type').notNull(),
  creatorName: text('creator_name'),
  originalTitle: text('original_title'),
  sourceUrl: text('source_url'),
  licenseVersion: text('license_version'),
  capturedAt: timestamp('captured_at'),
  proofStorageKey: text('proof_storage_key'),
  isModified: boolean('is_modified').default(false).notNull(),
  modificationNotes: text('modification_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const catalogItems = pgTable(
  'catalog_items',
  {
    id: uuid('id').default(sql`uuidv7()`).primaryKey(),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description').notNull(),
    /** Optional English copy; falls back to Indonesian (Q29). */
    titleEn: text('title_en'),
    descriptionEn: text('description_en'),
    primaryCategoryId: uuid('primary_category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    secondaryCategoryId: uuid('secondary_category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    modelFileId: uuid('model_file_id')
      .notNull()
      .references(() => modelFiles.id, { onDelete: 'restrict' }),
    licenseId: uuid('license_id')
      .notNull()
      .references(() => licenses.id, { onDelete: 'restrict' }),
    photosJson: jsonb('photos_json').$type<string[]>().default([]).notNull(),
    allowedPresetIds: text('allowed_preset_ids').array().notNull().default(sql`'{}'::text[]`),
    allowedMaterialCodes: text('allowed_material_codes').array().notNull().default(sql`ARRAY['PLA']::text[]`),
    isScalable: boolean('is_scalable').default(true).notNull(),
    minScalePct: integer('min_scale_pct').default(50).notNull(),
    maxScalePct: integer('max_scale_pct').default(150).notNull(),
    needsSupport: boolean('needs_support').default(false).notNull(),
    assemblyType: assemblyTypeEnum('assembly_type').default('SINGLE_PART').notNull(),
    purpose: catalogPurposeEnum('purpose').default('FUNCTIONAL').notNull(),
    sizeClass: sizeClassEnum('size_class').default('M').notNull(),
    designSource: designSourceEnum('design_source').default('SAF_OWNED').notNull(),
    digitalPriceIdr: integer('digital_price_idr'),
    ipCleared: boolean('ip_cleared').default(false).notNull(),
    noFoodSafeClaim: boolean('no_food_safe_claim').default(false).notNull(),
    status: catalogStatusEnum('status').default('DRAFT').notNull(),
    popularityScore: integer('popularity_score').default(0).notNull(),
    publishedAt: timestamp('published_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('catalog_items_status_idx').on(table.status),
    index('catalog_items_primary_cat_idx').on(table.primaryCategoryId),
    check(
      'digital_price_only_for_saf',
      sql`${table.digitalPriceIdr} IS NULL OR ${table.designSource} = 'SAF_OWNED'`,
    ),
  ],
);

export const catalogItemTags = pgTable(
  'catalog_item_tags',
  {
    catalogItemId: uuid('catalog_item_id')
      .notNull()
      .references(() => catalogItems.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.catalogItemId, table.tagId] })],
);

export const searchSynonyms = pgTable('search_synonyms', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  term: text('term').notNull().unique(),
  synonyms: text('synonyms').array().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const searchMissLogs = pgTable('search_miss_logs', {
  id: uuid('id').default(sql`uuidv7()`).primaryKey(),
  normalizedQuery: text('normalized_query').notNull().unique(),
  hitCount: integer('hit_count').default(1).notNull(),
  lastSearchedAt: timestamp('last_searched_at').defaultNow().notNull(),
});
