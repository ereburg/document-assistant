import type { OcrLayer } from "../contracts";
import type { ChatMetadata, ChatUIMessage } from "../rag/types";
import {
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  uniqueIndex,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import { EMBEDDING_DIMENSIONS } from "./constants";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: text("session_id").notNull(),
    title: text("title").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    status: text("status").notNull(),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    claimId: uuid("claim_id"),
    pageCount: integer("page_count"),
    processedChunks: integer("processed_chunks").notNull().default(0),
    totalChunks: integer("total_chunks"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("documents_queue_idx").on(table.status, table.availableAt),
    index("documents_session_created_idx").on(table.sessionId, table.createdAt),
  ],
);

export const ocrPages = pgTable(
  "ocr_pages",
  {
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    page: integer("page").notNull(),
    layer: jsonb("layer").$type<OcrLayer>().notNull(),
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
    idx: integer("idx").notNull(),
    content: text("content").notNull(),
    heading: text("heading"),
    page: integer("page"),
    tokenCount: integer("token_count").notNull(),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
    tsv: tsvector("tsv"),
    injectionFlag: boolean("injection_flag").notNull().default(false),
  },
  (table) => [
    index("chunks_document_idx").on(table.documentId, table.idx),
    index("chunks_embedding_hnsw").using("hnsw", table.embedding.op("vector_cosine_ops")),
    index("chunks_tsv_gin").using("gin", table.tsv),
  ],
);

export const chats = pgTable(
  "chats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    externalId: text("external_id").notNull(),
    sessionId: text("session_id").notNull(),
    title: text("title").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("chats_session_created_idx").on(table.sessionId, table.createdAt),
    uniqueIndex("chats_owner_key").on(table.sessionId, table.externalId),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    position: integer("position").notNull(),
    clientId: text("client_id").notNull(),
    metadata: jsonb("metadata").$type<ChatMetadata>(),
    citedRanks: jsonb("cited_ranks").$type<number[]>().notNull().default([]),
    parts: jsonb("parts").$type<ChatUIMessage["parts"]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("messages_chat_created_idx").on(table.chatId, table.createdAt),
    uniqueIndex("messages_chat_position").on(table.chatId, table.position),
    uniqueIndex("messages_chat_client_id").on(table.chatId, table.clientId),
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

export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  chatId: uuid("chat_id").references(() => chats.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  contact: text("contact").notNull(),
  summary: text("summary").notNull(),
  operationKey: text("operation_key").unique(),
  webhookStatus: text("webhook_status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const usageLogs = pgTable(
  "usage_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: text("session_id").notNull(),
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
  (table) => [index("usage_logs_session_created_idx").on(table.sessionId, table.createdAt)],
);

export const mockReceipts = pgTable("mock_receipts", {
  operationKey: text("operation_key").primaryKey(),
  id: uuid("id").defaultRandom().notNull(),
});
