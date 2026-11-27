CREATE TYPE "public"."assembly_type" AS ENUM('SINGLE_PART', 'MULTI_PART');--> statement-breakpoint
CREATE TYPE "public"."catalog_purpose" AS ENUM('FUNCTIONAL', 'DECORATIVE');--> statement-breakpoint
CREATE TYPE "public"."catalog_status" AS ENUM('DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."design_source" AS ENUM('SAF_OWNED', 'COMMUNITY');--> statement-breakpoint
CREATE TYPE "public"."license_type" AS ENUM('SAF_OWNED', 'CC0', 'CC_BY');--> statement-breakpoint
CREATE TYPE "public"."size_class" AS ENUM('S', 'M', 'L');--> statement-breakpoint
CREATE TYPE "public"."funnel_event" AS ENUM('quote_created', 'cart_added', 'checkout_started', 'order_paid');--> statement-breakpoint
CREATE TYPE "public"."order_item_type" AS ENUM('UPLOAD_PRINT', 'LIBRARY_PRINT', 'DIGITAL');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('awaiting_payment', 'paid', 'queued', 'printing', 'qc', 'packed', 'shipped', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('PENDING', 'PAID', 'FAILED', 'EXPIRED', 'REFUNDED');--> statement-breakpoint
CREATE TYPE "public"."production_job_status" AS ENUM('QUEUED', 'PRINTING', 'QC', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."assessment_status" AS ENUM('PASS', 'WARN', 'MANUAL_REVIEW', 'REJECT');--> statement-breakpoint
CREATE TYPE "public"."model_format" AS ENUM('stl', '3mf', 'obj');--> statement-breakpoint
CREATE TYPE "public"."model_source_type" AS ENUM('UPLOAD', 'CATALOG');--> statement-breakpoint
CREATE TYPE "public"."filament_finish" AS ENUM('matte', 'silk', 'metallic');--> statement-breakpoint
CREATE TYPE "public"."printer_status" AS ENUM('ACTIVE', 'MAINTENANCE', 'INACTIVE');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "addresses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" text NOT NULL,
	"label" text DEFAULT 'Rumah' NOT NULL,
	"recipient_name" text NOT NULL,
	"phone" text NOT NULL,
	"street" text NOT NULL,
	"destination_id" text NOT NULL,
	"province_name" text NOT NULL,
	"city_name" text NOT NULL,
	"district_name" text NOT NULL,
	"subdistrict_name" text,
	"postal_code" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"impersonated_by" text,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"role" text DEFAULT 'customer' NOT NULL,
	"banned" boolean DEFAULT false,
	"ban_reason" text,
	"ban_expires" timestamp,
	"phone" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalog_item_tags" (
	"catalog_item_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "catalog_item_tags_catalog_item_id_tag_id_pk" PRIMARY KEY("catalog_item_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "catalog_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"description" text NOT NULL,
	"title_en" text,
	"description_en" text,
	"primary_category_id" uuid NOT NULL,
	"secondary_category_id" uuid,
	"model_file_id" uuid NOT NULL,
	"license_id" uuid NOT NULL,
	"photos_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allowed_preset_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"allowed_material_codes" text[] DEFAULT ARRAY['PLA']::text[] NOT NULL,
	"is_scalable" boolean DEFAULT true NOT NULL,
	"min_scale_pct" integer DEFAULT 50 NOT NULL,
	"max_scale_pct" integer DEFAULT 150 NOT NULL,
	"needs_support" boolean DEFAULT false NOT NULL,
	"assembly_type" "assembly_type" DEFAULT 'SINGLE_PART' NOT NULL,
	"purpose" "catalog_purpose" DEFAULT 'FUNCTIONAL' NOT NULL,
	"size_class" "size_class" DEFAULT 'M' NOT NULL,
	"design_source" "design_source" DEFAULT 'SAF_OWNED' NOT NULL,
	"digital_price_idr" integer,
	"ip_cleared" boolean DEFAULT false NOT NULL,
	"no_food_safe_claim" boolean DEFAULT false NOT NULL,
	"status" "catalog_status" DEFAULT 'DRAFT' NOT NULL,
	"popularity_score" integer DEFAULT 0 NOT NULL,
	"published_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_items_slug_unique" UNIQUE("slug"),
	CONSTRAINT "digital_price_only_for_saf" CHECK ("catalog_items"."digital_price_idr" IS NULL OR "catalog_items"."design_source" = 'SAF_OWNED')
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"name_en" text,
	"slug" text NOT NULL,
	"parent_id" uuid,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"description" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "licenses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"type" "license_type" NOT NULL,
	"creator_name" text,
	"original_title" text,
	"source_url" text,
	"license_version" text,
	"captured_at" timestamp,
	"proof_storage_key" text,
	"is_modified" boolean DEFAULT false NOT NULL,
	"modification_notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "search_miss_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"normalized_query" text NOT NULL,
	"hit_count" integer DEFAULT 1 NOT NULL,
	"last_searched_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "search_miss_logs_normalized_query_unique" UNIQUE("normalized_query")
);
--> statement-breakpoint
CREATE TABLE "search_synonyms" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"term" text NOT NULL,
	"synonyms" text[] NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "search_synonyms_term_unique" UNIQUE("term")
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	CONSTRAINT "tags_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"payload_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cart_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"cart_id" uuid NOT NULL,
	"item_type" "order_item_type" NOT NULL,
	"model_file_id" uuid NOT NULL,
	"catalog_item_id" uuid,
	"assessment_id" uuid,
	"slice_result_id" uuid,
	"filament_id" uuid,
	"slot_filament_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"preset_id" uuid,
	"quantity" integer DEFAULT 1 NOT NULL,
	"scale_factor" double precision DEFAULT 1 NOT NULL,
	"quote_expires_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "carts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" text,
	"guest_token" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "carts_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "carts_guest_token_unique" UNIQUE("guest_token")
);
--> statement-breakpoint
CREATE TABLE "digital_downloads" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"order_item_id" uuid NOT NULL,
	"file_version" text DEFAULT '1.0' NOT NULL,
	"token" text NOT NULL,
	"download_count" integer DEFAULT 0 NOT NULL,
	"max_downloads" integer DEFAULT 5 NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "digital_downloads_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "funnel_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event" "funnel_event" NOT NULL,
	"session_id" text NOT NULL,
	"user_id" text,
	"ref_id" text,
	"occurred_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"order_id" uuid NOT NULL,
	"item_type" "order_item_type" NOT NULL,
	"title" text NOT NULL,
	"model_file_id" uuid,
	"catalog_item_id" uuid,
	"slice_result_id" uuid,
	"filament_id" uuid,
	"preset_id" uuid,
	"nozzle_diameter_mm" double precision,
	"quantity" integer DEFAULT 1 NOT NULL,
	"estimated_weight_g" double precision DEFAULT 0 NOT NULL,
	"estimated_time_seconds" integer DEFAULT 0 NOT NULL,
	"locked_unit_price_idr" integer NOT NULL,
	"locked_line_total_idr" integer NOT NULL,
	"pricing_snapshot_json" jsonb NOT NULL,
	"is_price_overridden" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"order_number" text NOT NULL,
	"user_id" text NOT NULL,
	"status" "order_status" DEFAULT 'awaiting_payment' NOT NULL,
	"subtotal_idr" integer NOT NULL,
	"shipping_cost_idr" integer DEFAULT 0 NOT NULL,
	"total_idr" integer NOT NULL,
	"shipping_address_snapshot_json" jsonb NOT NULL,
	"estimated_completion_at" timestamp,
	"payment_expires_at" timestamp NOT NULL,
	"customer_notes" text,
	"paid_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "orders_order_number_unique" UNIQUE("order_number")
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"order_id" uuid NOT NULL,
	"gateway" text DEFAULT 'DUITKU' NOT NULL,
	"gateway_ref" text,
	"payment_method" text,
	"amount_idr" integer NOT NULL,
	"status" "payment_status" DEFAULT 'PENDING' NOT NULL,
	"payment_url" text,
	"qr_string" text,
	"va_number" text,
	"raw_webhook_json" jsonb,
	"paid_at" timestamp,
	"expires_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pricing_configs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"waste_and_risk_pct" double precision NOT NULL,
	"payment_fee_reserve_pct" double precision DEFAULT 0 NOT NULL,
	"machine_rate_per_hour_idr" integer NOT NULL,
	"post_processing_per_unit_idr" integer NOT NULL,
	"setup_fee_per_line_idr" integer NOT NULL,
	"min_line_price_idr" integer NOT NULL,
	"rounding_step_idr" integer DEFAULT 100 NOT NULL,
	"quote_validity_days" integer DEFAULT 7 NOT NULL,
	"packaging_weight_g" integer DEFAULT 100 NOT NULL,
	"packaging_padding_mm" integer DEFAULT 20 NOT NULL,
	"is_configured" boolean DEFAULT false NOT NULL,
	"effective_from" timestamp DEFAULT now() NOT NULL,
	"created_by" text
);
--> statement-breakpoint
CREATE TABLE "production_jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"order_item_id" uuid NOT NULL,
	"printer_id" uuid NOT NULL,
	"nozzle_diameter_mm" double precision NOT NULL,
	"filament_id" uuid,
	"slice_result_id" uuid,
	"gcode_storage_key" text,
	"status" "production_job_status" DEFAULT 'QUEUED' NOT NULL,
	"attempt_number" integer DEFAULT 1 NOT NULL,
	"priority_due_at" timestamp NOT NULL,
	"started_at" timestamp,
	"completed_at" timestamp,
	"actual_weight_g" double precision,
	"actual_time_seconds" integer,
	"failure_reason" text,
	"operator_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"order_id" uuid NOT NULL,
	"amount_idr" integer NOT NULL,
	"note" text NOT NULL,
	"proof_storage_key" text,
	"refunded_at" timestamp DEFAULT now() NOT NULL,
	"created_by" text
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"order_id" uuid NOT NULL,
	"courier" text DEFAULT 'jnt' NOT NULL,
	"service_code" text,
	"weight_grams" integer NOT NULL,
	"volumetric_weight_grams" integer DEFAULT 0 NOT NULL,
	"shipping_cost_idr" integer NOT NULL,
	"awb_number" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"tracking_history_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"shipped_at" timestamp,
	"delivered_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "shipments_order_id_unique" UNIQUE("order_id")
);
--> statement-breakpoint
CREATE TABLE "shop_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"print_hours_per_day" double precision DEFAULT 12 NOT NULL,
	"work_days" jsonb DEFAULT '[1,2,3,4,5,6]'::jsonb NOT NULL,
	"holidays" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"daily_order_cap" integer,
	"soft_launch" boolean DEFAULT true NOT NULL,
	"checkout_allowlist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"model_file_id" uuid NOT NULL,
	"printer_id" uuid NOT NULL,
	"nozzle_diameter_mm" double precision NOT NULL,
	"material_code" text NOT NULL,
	"scale_factor" double precision DEFAULT 1 NOT NULL,
	"status" "assessment_status" NOT NULL,
	"checks_json" jsonb NOT NULL,
	"reviewed_by" text,
	"override_price_idr" integer,
	"review_notes" text,
	"reviewed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "model_files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"parent_file_id" uuid,
	"owner_id" text,
	"guest_token" text,
	"original_filename" text NOT NULL,
	"sha256" text NOT NULL,
	"format" "model_format" NOT NULL,
	"size_bytes" bigint NOT NULL,
	"storage_key" text NOT NULL,
	"preview_storage_key" text,
	"dim_x_mm" double precision,
	"dim_y_mm" double precision,
	"dim_z_mm" double precision,
	"volume_cm3" double precision,
	"face_count" integer,
	"is_repaired" boolean DEFAULT false NOT NULL,
	"source_type" "model_source_type" DEFAULT 'UPLOAD' NOT NULL,
	"expires_at" timestamp,
	"deleted_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "slice_results" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"model_file_id" uuid NOT NULL,
	"printer_id" uuid NOT NULL,
	"nozzle_id" uuid NOT NULL,
	"preset_id" uuid NOT NULL,
	"material_id" uuid NOT NULL,
	"scale_factor_bp" integer DEFAULT 10000 NOT NULL,
	"orientation_hash" text DEFAULT 'auto' NOT NULL,
	"profile_version" text DEFAULT 'stock' NOT NULL,
	"slot_count" integer DEFAULT 1 NOT NULL,
	"filament_weight_g" double precision NOT NULL,
	"print_time_seconds" integer NOT NULL,
	"filament_meters" double precision DEFAULT 0 NOT NULL,
	"layer_count" integer DEFAULT 0 NOT NULL,
	"support_required" boolean DEFAULT false NOT NULL,
	"output_storage_key" text,
	"slicer_warnings_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "filaments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"material_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"brand" text NOT NULL,
	"color_name" text NOT NULL,
	"color_hex" text NOT NULL,
	"finish" "filament_finish" DEFAULT 'matte' NOT NULL,
	"translucent" boolean DEFAULT false NOT NULL,
	"price_per_kg_idr" integer NOT NULL,
	"density_g_cm3" double precision DEFAULT 1.24 NOT NULL,
	"stock_grams" integer DEFAULT 0 NOT NULL,
	"reserved_grams" integer DEFAULT 0 NOT NULL,
	"min_threshold_grams" integer DEFAULT 200 NOT NULL,
	"filament_profile_key" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "filaments_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "materials" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"requires_enclosure" boolean DEFAULT false NOT NULL,
	"supports_multi_color" boolean DEFAULT false NOT NULL,
	"operational_notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "materials_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "printer_nozzles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"printer_id" uuid NOT NULL,
	"diameter_mm" double precision NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"machine_profile_key" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "printers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"model" text NOT NULL,
	"build_x_mm" integer DEFAULT 256 NOT NULL,
	"build_y_mm" integer DEFAULT 256 NOT NULL,
	"build_z_mm" integer DEFAULT 256 NOT NULL,
	"safety_margin_mm" integer DEFAULT 6 NOT NULL,
	"supported_materials" text[] DEFAULT ARRAY['PLA','PETG','ABS','ASA','TPU']::text[] NOT NULL,
	"has_enclosure" boolean DEFAULT true NOT NULL,
	"status" "printer_status" DEFAULT 'ACTIVE' NOT NULL,
	"time_correction_factor" double precision DEFAULT 1 NOT NULL,
	"daily_order_cap" integer DEFAULT 20 NOT NULL,
	"daily_operating_hours" integer DEFAULT 16 NOT NULL,
	"qc_buffer_hours" integer DEFAULT 12 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "printers_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "quality_presets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"nozzle_diameter_mm" double precision NOT NULL,
	"layer_height_mm" double precision NOT NULL,
	"infill_percent" integer DEFAULT 15 NOT NULL,
	"process_profile_key" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "quality_presets_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_item_tags" ADD CONSTRAINT "catalog_item_tags_catalog_item_id_catalog_items_id_fk" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_item_tags" ADD CONSTRAINT "catalog_item_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_primary_category_id_categories_id_fk" FOREIGN KEY ("primary_category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_secondary_category_id_categories_id_fk" FOREIGN KEY ("secondary_category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_model_file_id_model_files_id_fk" FOREIGN KEY ("model_file_id") REFERENCES "public"."model_files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_license_id_licenses_id_fk" FOREIGN KEY ("license_id") REFERENCES "public"."licenses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_carts_id_fk" FOREIGN KEY ("cart_id") REFERENCES "public"."carts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_model_file_id_model_files_id_fk" FOREIGN KEY ("model_file_id") REFERENCES "public"."model_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_catalog_item_id_catalog_items_id_fk" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_slice_result_id_slice_results_id_fk" FOREIGN KEY ("slice_result_id") REFERENCES "public"."slice_results"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_filament_id_filaments_id_fk" FOREIGN KEY ("filament_id") REFERENCES "public"."filaments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_preset_id_quality_presets_id_fk" FOREIGN KEY ("preset_id") REFERENCES "public"."quality_presets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "digital_downloads" ADD CONSTRAINT "digital_downloads_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "funnel_events" ADD CONSTRAINT "funnel_events_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_model_file_id_model_files_id_fk" FOREIGN KEY ("model_file_id") REFERENCES "public"."model_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_catalog_item_id_catalog_items_id_fk" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_slice_result_id_slice_results_id_fk" FOREIGN KEY ("slice_result_id") REFERENCES "public"."slice_results"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_filament_id_filaments_id_fk" FOREIGN KEY ("filament_id") REFERENCES "public"."filaments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_preset_id_quality_presets_id_fk" FOREIGN KEY ("preset_id") REFERENCES "public"."quality_presets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pricing_configs" ADD CONSTRAINT "pricing_configs_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_printer_id_printers_id_fk" FOREIGN KEY ("printer_id") REFERENCES "public"."printers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_filament_id_filaments_id_fk" FOREIGN KEY ("filament_id") REFERENCES "public"."filaments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_slice_result_id_slice_results_id_fk" FOREIGN KEY ("slice_result_id") REFERENCES "public"."slice_results"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_operator_id_user_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_model_file_id_model_files_id_fk" FOREIGN KEY ("model_file_id") REFERENCES "public"."model_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_printer_id_printers_id_fk" FOREIGN KEY ("printer_id") REFERENCES "public"."printers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_files" ADD CONSTRAINT "model_files_parent_file_id_model_files_id_fk" FOREIGN KEY ("parent_file_id") REFERENCES "public"."model_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_files" ADD CONSTRAINT "model_files_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slice_results" ADD CONSTRAINT "slice_results_model_file_id_model_files_id_fk" FOREIGN KEY ("model_file_id") REFERENCES "public"."model_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slice_results" ADD CONSTRAINT "slice_results_printer_id_printers_id_fk" FOREIGN KEY ("printer_id") REFERENCES "public"."printers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slice_results" ADD CONSTRAINT "slice_results_nozzle_id_printer_nozzles_id_fk" FOREIGN KEY ("nozzle_id") REFERENCES "public"."printer_nozzles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slice_results" ADD CONSTRAINT "slice_results_preset_id_quality_presets_id_fk" FOREIGN KEY ("preset_id") REFERENCES "public"."quality_presets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slice_results" ADD CONSTRAINT "slice_results_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "filaments" ADD CONSTRAINT "filaments_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "printer_nozzles" ADD CONSTRAINT "printer_nozzles_printer_id_printers_id_fk" FOREIGN KEY ("printer_id") REFERENCES "public"."printers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "addresses_user_id_idx" ON "addresses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "catalog_items_status_idx" ON "catalog_items" USING btree ("status");--> statement-breakpoint
CREATE INDEX "catalog_items_primary_cat_idx" ON "catalog_items" USING btree ("primary_category_id");--> statement-breakpoint
CREATE INDEX "categories_parent_idx" ON "categories" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "cart_items_cart_idx" ON "cart_items" USING btree ("cart_id");--> statement-breakpoint
CREATE INDEX "funnel_events_event_time_idx" ON "funnel_events" USING btree ("event","occurred_at");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "orders_user_idx" ON "orders" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "orders_status_idx" ON "orders" USING btree ("status");--> statement-breakpoint
CREATE INDEX "payments_order_idx" ON "payments" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "payments_gateway_ref_idx" ON "payments" USING btree ("gateway_ref");--> statement-breakpoint
CREATE INDEX "production_jobs_status_idx" ON "production_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "production_jobs_nozzle_idx" ON "production_jobs" USING btree ("nozzle_diameter_mm");--> statement-breakpoint
CREATE INDEX "assessments_model_file_idx" ON "assessments" USING btree ("model_file_id");--> statement-breakpoint
CREATE INDEX "assessments_status_idx" ON "assessments" USING btree ("status");--> statement-breakpoint
CREATE INDEX "model_files_owner_idx" ON "model_files" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "model_files_guest_idx" ON "model_files" USING btree ("guest_token");--> statement-breakpoint
CREATE INDEX "model_files_sha256_idx" ON "model_files" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "model_files_expires_idx" ON "model_files" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "slice_results_cache_key_uidx" ON "slice_results" USING btree ("model_file_id","printer_id","nozzle_id","preset_id","material_id","scale_factor_bp","orientation_hash","profile_version");--> statement-breakpoint
CREATE INDEX "filaments_material_id_idx" ON "filaments" USING btree ("material_id");--> statement-breakpoint
CREATE UNIQUE INDEX "printer_nozzles_printer_diameter_uidx" ON "printer_nozzles" USING btree ("printer_id","diameter_mm");