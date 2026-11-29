ALTER TYPE "public"."funnel_event" ADD VALUE 'visit';--> statement-breakpoint
ALTER TYPE "public"."funnel_event" ADD VALUE 'upload_created';--> statement-breakpoint
CREATE TABLE "account_deletion_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"used_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "account_deletion_requests_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "anonymized_at" timestamp;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD COLUMN "resliced_on_pc" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD COLUMN "pc_est_weight_g" double precision;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD COLUMN "pc_est_time_seconds" integer;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD COLUMN "reserved_grams_json" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD COLUMN "wasted_weight_g" double precision;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "transfer_reference" text;--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN "override_weight_g" double precision;--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN "override_time_seconds" integer;--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN "override_expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "assessments" ADD COLUMN "rejection_reason" text;--> statement-breakpoint
ALTER TABLE "account_deletion_requests" ADD CONSTRAINT "account_deletion_requests_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_deletion_requests_user_idx" ON "account_deletion_requests" USING btree ("user_id");