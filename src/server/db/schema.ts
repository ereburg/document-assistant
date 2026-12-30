import "server-only";

import {
  boolean,
  customType,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { ChatUIMessage } from "@/entities/chat-message";
import { user } from "./auth-schema";
import { EMBEDDING_DIMENSIONS } from "./constants";

export { account, session, user, verification } from "./auth-schema";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    isDemoCorpus: boolean("is_demo_corpus").notNull().default(false),
    uploadOperationId: uuid("upload_operation_id"),
    title: text("title").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    status: text("status").notNull(),
    error: text("error"),
    pageCount: integer("page_count"),
    attempts: integer("attempts").notNull().default(0),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    claimId: uuid("claim_id"),
    processedChunks: integer("processed_chunks").notNull().default(0),
    totalChunks: integer("total_chunks"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("documents_queue_idx").on(table.status, table.availableAt),
    uniqueIndex("documents_owner_upload_operation").on(table.userId, table.uploadOperationId),
    index("documents_user_created_idx").on(table.userId, table.createdAt),
    index("documents_demo_corpus_idx").on(table.isDemoCorpus),
  ],
);

export const ocrPages = pgTable(
  "ocr_pages",
  {
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    page: integer("page").notNull(),
    layer: jsonb("layer").notNull(),
  },
  (table) => [primaryKey({ columns: [table.documentId, table.page] })],
);

export const chunks = pgTable(
  "chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    content: text("content").notNull(),
    heading: text("heading"),
    page: integer("page"),
    tokenCount: integer("token_count").notNull(),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),
    embeddingModel: text("embedding_model"),
    tsv: tsvector("tsv"),
    injectionFlag: boolean("injection_flag").notNull().default(false),
  },
  (table) => [
    index("chunks_document_idx").on(table.documentId, table.idx),
    index("chunks_user_idx").on(table.userId),
    index("chunks_embedding_hnsw")
      .using("hnsw", table.embedding.op("vector_cosine_ops"))
      .where(sql`"embedding" IS NOT NULL`),
    index("chunks_tsv_gin").using("gin", table.tsv),
  ],
);

export const chats = pgTable(
  "chats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    externalId: text("external_id").notNull(),
    space: text("library_space", { enum: ["personal", "examples", "legacy"] })
      .notNull()
      .default("legacy"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chats_library_recent").on(table.userId, table.space, table.updatedAt, table.id),
    index("chats_recent").on(table.userId, table.updatedAt),
    uniqueIndex("chats_owner_key").on(table.userId, table.externalId),
    index("chats_user_created_idx").on(table.userId, table.createdAt),
    index("chats_user_external_idx").on(table.userId, table.externalId),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    parts: jsonb("parts").$type<ChatUIMessage["parts"]>().notNull(),
    position: integer("position"),
    clientId: text("client_id"),
    metadata: jsonb("metadata").$type<NonNullable<ChatUIMessage["metadata"]>>(),
    citedRanks: jsonb("cited_ranks").$type<number[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("messages_chat_position").on(table.chatId, table.position),
    uniqueIndex("messages_chat_client_id").on(table.chatId, table.clientId),
    index("messages_chat_created_idx").on(table.chatId, table.createdAt),
    index("messages_user_idx").on(table.userId),
  ],
);

export const messageCitations = pgTable(
  "message_citations",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    chunkId: uuid("chunk_id")
      .notNull()
      .references(() => chunks.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    score: doublePrecision("score").notNull(),
  },
  (table) => [index("message_citations_message_idx").on(table.messageId, table.rank)],
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    chatId: uuid("chat_id").references(() => chats.id, { onDelete: "set null" }),
    operationKey: text("operation_key").unique(),
    name: text("name").notNull(),
    contact: text("contact").notNull(),
    summary: text("summary").notNull(),
    webhookStatus: text("webhook_status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("leads_user_idx").on(table.userId)],
);

export const usageLogs = pgTable(
  "usage_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costRub: doublePrecision("cost_rub").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    requestId: text("request_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("usage_logs_user_created_idx").on(table.userId, table.createdAt)],
);

export const userProviderSettings = pgTable(
  "user_provider_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    providerId: text("provider_id").notNull(),
    encryptedApiKey: text("encrypted_api_key").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    keyVersion: integer("key_version").notNull().default(1),
    keyHint: text("key_hint").notNull(),
    defaultModel: text("default_model"),
    extraConfig: jsonb("extra_config"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("user_provider_settings_user_provider_idx").on(table.userId, table.providerId),
    index("user_provider_settings_user_idx").on(table.userId),
  ],
);

export const rateLimitCounters = pgTable(
  "rate_limit_counters",
  {
    subjectKey: text("subject_key").notNull(),
    bucket: text("bucket").notNull(),
    windowKind: text("window_kind").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.subjectKey, table.bucket, table.windowKind, table.windowStart] }),
    index("rate_limit_counters_window_start_idx").on(table.windowStart),
  ],
);

export const questionQuota = pgTable(
  "question_quota",
  {
    userId: text("user_id").notNull(),
    slot: integer("slot").notNull(),
    dayStart: timestamp("day_start", { withTimezone: true }).notNull(),
    reservation: uuid("reservation").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ name: "question_quota_pkey", columns: [table.userId, table.slot] }),
    foreignKey({
      name: "question_quota_user_id_fkey",
      columns: [table.userId],
      foreignColumns: [user.id],
    }).onDelete("cascade"),
  ],
);
