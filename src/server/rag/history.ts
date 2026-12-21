import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";
import type { ChatSummaryDto } from "@/entities/chat/model/types";
import type { ChatUIMessage } from "@/entities/chat-message/model/types";
import { getDb } from "@/server/db/client";
import { chats, messages } from "@/server/db/schema";

export async function listChats(userId: string): Promise<ChatSummaryDto[]> {
  const rows = await getDb()
    .select({
      id: chats.id,
      externalId: chats.externalId,
      title: chats.title,
      createdAt: chats.createdAt,
    })
    .from(chats)
    .where(eq(chats.userId, userId))
    .orderBy(desc(chats.createdAt))
    .limit(40);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function readChat(userId: string, externalId: string) {
  const db = getDb();
  const [chat] = await db
    .select({
      id: chats.id,
      externalId: chats.externalId,
      title: chats.title,
      createdAt: chats.createdAt,
    })
    .from(chats)
    .where(and(eq(chats.userId, userId), eq(chats.externalId, externalId)));
  if (!chat) return null;
  const stored = await db
    .select({ id: messages.id, role: messages.role, parts: messages.parts })
    .from(messages)
    .where(and(eq(messages.chatId, chat.id), eq(messages.userId, userId)))
    .orderBy(asc(messages.createdAt));
  const history = stored
    .filter((row) => row.role === "user" || row.role === "assistant")
    .map(
      (row) =>
        ({
          id: row.id,
          role: row.role as "user" | "assistant",
          parts: row.parts,
        }) as ChatUIMessage,
    );
  return {
    chat: { ...chat, createdAt: chat.createdAt.toISOString() },
    messages: history,
  };
}
