ALTER TABLE "documents" ADD COLUMN "processed_chunks" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "total_chunks" integer;