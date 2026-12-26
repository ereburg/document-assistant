CREATE TABLE "mock_receipts" (
	"operation_key" text PRIMARY KEY NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "available_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "claim_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "operation_key" text;--> statement-breakpoint
CREATE INDEX "documents_queue_idx" ON "documents" USING btree ("status","available_at");--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_operation_key_unique" UNIQUE("operation_key");