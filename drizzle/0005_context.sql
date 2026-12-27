ALTER TABLE "documents" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "available_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "claim_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "operation_key" text;--> statement-breakpoint
CREATE INDEX "documents_queue_idx" ON "documents" USING btree ("status","available_at");--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_operation_key_unique" UNIQUE("operation_key");
--> statement-breakpoint
ALTER TABLE "chats" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "position" integer;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "client_id" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "metadata" jsonb;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "cited_ranks" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- Legacy writes had one transaction timestamp per conversation. Physical
-- insertion order is the best available tie breaker for those rows.
WITH ordered AS (
  SELECT id, row_number() OVER (PARTITION BY chat_id ORDER BY created_at, ctid) - 1 AS pos
  FROM messages
)
UPDATE messages m SET position = o.pos, client_id = m.id::text,
  cited_ranks = COALESCE((SELECT jsonb_agg(rank ORDER BY rank) FROM message_citations WHERE message_id = m.id), '[]'::jsonb)
FROM ordered o WHERE m.id = o.id;
--> statement-breakpoint
CREATE INDEX chats_recent ON chats (user_id, updated_at);
--> statement-breakpoint
UPDATE chats c SET updated_at = COALESCE((SELECT max(created_at) FROM messages WHERE chat_id = c.id), c.created_at);
--> statement-breakpoint
WITH duplicates AS (
  SELECT id, row_number() OVER (PARTITION BY user_id, external_id ORDER BY updated_at DESC, id) AS n FROM chats
)
UPDATE chats c SET external_id = gen_random_uuid()::text FROM duplicates d WHERE d.id = c.id AND d.n > 1;
--> statement-breakpoint
CREATE UNIQUE INDEX "chats_owner_key" ON "chats" USING btree ("user_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_chat_position" ON "messages" USING btree ("chat_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_chat_client_id" ON "messages" USING btree ("chat_id","client_id");

--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "processed_chunks" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "total_chunks" integer;
--> statement-breakpoint
CREATE TABLE "ocr_pages" (
	"document_id" uuid NOT NULL,
	"page" integer NOT NULL,
	"layer" jsonb NOT NULL,
	CONSTRAINT "ocr_pages_document_id_page_pk" PRIMARY KEY("document_id","page")
);
--> statement-breakpoint
ALTER TABLE "ocr_pages" ADD CONSTRAINT "ocr_pages_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;