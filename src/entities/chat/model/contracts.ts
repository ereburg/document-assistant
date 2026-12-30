import { z } from "zod";
import { chatId, type ChatUIMessage } from "@/entities/chat-message/@x/chat";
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
  space: z.enum(["personal", "examples", "legacy"]).optional(),
  id: chatId,
  messages: z.array(message).transform((rows) => rows as ChatUIMessage[]),
});
export type Conversation = z.infer<typeof chatDetail>;
