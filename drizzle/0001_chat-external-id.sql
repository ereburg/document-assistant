ALTER TABLE "chats" ADD COLUMN "external_id" text NOT NULL;--> statement-breakpoint
CREATE INDEX "chats_session_external_idx" ON "chats" USING btree ("session_id","external_id");