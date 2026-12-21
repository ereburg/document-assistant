DROP INDEX IF EXISTS "chunks_embedding_hnsw";
--> statement-breakpoint
ALTER TABLE "chunks" ALTER COLUMN "embedding" DROP NOT NULL;
--> statement-breakpoint
UPDATE "chunks" SET "embedding" = NULL;
--> statement-breakpoint
ALTER TABLE "chunks" ALTER COLUMN "embedding" TYPE vector(1024);
--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "embedding_model" text;
--> statement-breakpoint
CREATE INDEX "chunks_embedding_hnsw" ON "chunks" USING hnsw ("embedding" vector_cosine_ops) WHERE "embedding" IS NOT NULL;
--> statement-breakpoint
UPDATE "documents" SET "status" = 'queued', "error" = NULL WHERE "is_demo_corpus" = true AND "status" IN ('ready', 'embedding', 'parsing');
--> statement-breakpoint
UPDATE "documents" SET "status" = 'failed', "error" = 'Индекс документа устарел после обновления поиска. Нажмите «Повторить».' WHERE "is_demo_corpus" = false AND "status" IN ('ready', 'embedding', 'parsing', 'queued');
--> statement-breakpoint
DELETE FROM "chunks";
--> statement-breakpoint
CREATE TABLE "user_provider_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"encrypted_api_key" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"key_hint" text NOT NULL,
	"default_model" text,
	"extra_config" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_provider_settings" ADD CONSTRAINT "user_provider_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "user_provider_settings_user_provider_idx" ON "user_provider_settings" USING btree ("user_id","provider_id");
--> statement-breakpoint
CREATE INDEX "user_provider_settings_user_idx" ON "user_provider_settings" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE "rate_limit_counters" (
	"subject_key" text NOT NULL,
	"bucket" text NOT NULL,
	"window_kind" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limit_counters_subject_key_bucket_window_kind_window_start_pk" PRIMARY KEY("subject_key","bucket","window_kind","window_start")
);
--> statement-breakpoint
CREATE INDEX "rate_limit_counters_window_start_idx" ON "rate_limit_counters" USING btree ("window_start");
