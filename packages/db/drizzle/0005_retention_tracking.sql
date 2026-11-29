ALTER TABLE "orders" ADD COLUMN "closed_at" timestamp;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "tracking_status" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "tracking_checked_at" timestamp;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "tracking_changed_at" timestamp;--> statement-breakpoint
ALTER TABLE "slice_results" ADD COLUMN "gcode_purged_at" timestamp;
--> statement-breakpoint
UPDATE "orders" SET "closed_at" = "updated_at" WHERE "status" IN ('completed', 'cancelled') AND "closed_at" IS NULL;--> statement-breakpoint
UPDATE "model_files" SET "original_filename" = 'deleted-' || left("id"::text, 8) || '.' || "format"::text WHERE "deleted_at" IS NOT NULL;
