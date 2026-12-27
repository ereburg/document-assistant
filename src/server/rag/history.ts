import "server-only";

import { desc, eq } from "drizzle-orm";
import type { ChatSummaryDto } from "@/entities/chat/model/types";
import { loadChat } from "./persist";
import { getDb } from "@/server/db/client";
import { chats } from "@/server/db/schema";

export async function listChats(userId: string): Promise<ChatSummaryDto[]> {
  const rows = await getDb()
    .select({
      id: chats.id,
      externalId: chats.externalId,
      title: chats.title,
      createdAt: chats.createdAt,
      updatedAt: chats.updatedAt,
    })
    .from(chats)
    .where(eq(chats.userId, userId))
    .orderBy(desc(chats.updatedAt));
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function readChat(userId: string, externalId: string) {
  const row = await loadChat(userId, externalId);
  if (!row) return null;
  const { id, title, createdAt } = row.chat;
  return { chat: { id, title, externalId, createdAt: createdAt.toISOString() }, messages: row.messages };
}
