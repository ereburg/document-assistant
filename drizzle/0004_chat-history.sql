DROP INDEX "chats_session_external_idx";--> statement-breakpoint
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
ALTER TABLE messages ALTER COLUMN position SET NOT NULL, ALTER COLUMN client_id SET NOT NULL;
--> statement-breakpoint
UPDATE chats c SET updated_at = COALESCE((SELECT max(created_at) FROM messages WHERE chat_id = c.id), c.created_at);
--> statement-breakpoint
WITH duplicates AS (
  SELECT id, row_number() OVER (PARTITION BY session_id, external_id ORDER BY updated_at DESC, id) AS n FROM chats
)
UPDATE chats c SET external_id = gen_random_uuid()::text FROM duplicates d WHERE d.id = c.id AND d.n > 1;
--> statement-breakpoint
CREATE UNIQUE INDEX "chats_owner_key" ON "chats" USING btree ("session_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_chat_position" ON "messages" USING btree ("chat_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_chat_client_id" ON "messages" USING btree ("chat_id","client_id");
