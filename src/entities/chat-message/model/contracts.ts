import { z } from "zod";
import type { ChatUIMessage } from "./types";

// Boxes in the rasterized page's coordinate system (after intrinsic PDF rotation).
export const ocrLayer = z.object({
  width: z.number().positive(),
  height: z.number().positive(),
  words: z.array(z.tuple([z.string(), z.number(), z.number(), z.number(), z.number()])),
});
export type OcrLayer = z.infer<typeof ocrLayer>;

export const documentLabels = {
  queued: "В очереди",
  parsing: "Чтение файла",
  embedding: "Индексация",
  ready: "Готов",
  failed: "Ошибка",
} as const;
const documentBase = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(Object.keys(documentLabels) as (keyof typeof documentLabels)[]),
  error: z.string().nullable(),
  processedChunks: z.number().int().nonnegative().default(0),
  totalChunks: z.number().int().positive().nullable().default(null),
});
export type DocumentState = z.infer<typeof documentBase>;
export const documentList = z.object({
  maxBytes: z.number().positive().default(10485760),
  documents: z.array(
    documentBase.extend({
      demo: z.boolean(),
      createdAt: z.string(),
      sizeBytes: z.number(),
      pageCount: z.number().nullable(),
      mime: z.string(),
    }),
  ),
});
export const documentDetail = z.object({
  document: documentBase.extend({
    originalPdf: z.boolean().optional(),
    sizeBytes: z.number().optional(),
    mime: z.string().optional(),
    pageCount: z.number().nullable().optional(),
    demo: z.boolean().optional(),
    createdAt: z.string().optional(),
  }),
  ocrPages: z.array(z.number().int().positive()).optional(),
  chunks: z.array(
    z.object({
      id: z.string(),
      idx: z.number(),
      content: z.string(),
      heading: z.string().nullable().optional(),
      page: z.number().nullable(),
      tokenCount: z.number(),
    }),
  ),
});
export function badgeVariant(status: keyof typeof documentLabels) {
  return status === "ready" ? "default" : status === "failed" ? "destructive" : "secondary";
}

const breakdown = z.array(z.object({ key: z.string(), costRub: z.number(), requests: z.number() }));
export const usageResponse = z.object({
  todayBreakdown: z.object({ byProvider: breakdown, byKind: breakdown }),
  today: z.number(),
  platformToday: z.number().optional(),
  total: z.number(),
  limit: z.number(),
  byProvider: breakdown,
  byKind: breakdown,
});
export const providersResponse = z.object({
  providers: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      configured: z.boolean(),
      supportsTools: z.boolean(),
      supportsUsage: z.boolean(),
    }),
  ),
});

export const chatId = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[\w-]+$/);
export const renameChat = z.object({ title: z.string().trim().min(1).max(120) });
export const chatSummary = renameChat.extend({ id: chatId, updatedAt: z.string() });
export type ChatSummary = z.infer<typeof chatSummary>;
export const chatList = z.preprocess((value) => {
  if (value && typeof value === "object" && "chats" in value && Array.isArray(value.chats))
    return value.chats.map((row) => ({
      ...row,
      id: row.externalId,
      updatedAt: row.updatedAt ?? row.createdAt,
    }));
  return value;
}, z.array(chatSummary));
const message = z.object({
  id: chatId,
  role: z.enum(["user", "assistant"]),
  parts: z.array(z.looseObject({ type: z.string() })),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export const chatDetail = renameChat.extend({
  id: chatId,
  messages: z.array(message).transform((rows) => rows as ChatUIMessage[]),
});
export type Conversation = z.infer<typeof chatDetail>;

export const turnSchema = z.object({
  id: chatId,
  provider: z.string().max(80).optional(),
  previousId: chatId.nullable(),
  turn: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("question"),
      documentIds: z.array(z.string().uuid()).min(1).max(100).optional(),
      id: chatId,
      text: z.string().trim().min(1).max(8000),
    }),
    z.object({ type: z.literal("approval"), id: z.string().min(1), approved: z.boolean() }),
  ]),
});
export type TurnRequest = z.infer<typeof turnSchema>;
