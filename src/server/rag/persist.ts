import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { chats, messageCitations, messages } from "@/server/db/schema";
import type { ChatUIMessage, CitationSource } from "./types";

export async function persistChat(input: {
  externalId: string;
  userId: string;
  title: string;
  history: ChatUIMessage[];
  sources: CitationSource[];
}) {
  const db = getDb();
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: chats.id })
      .from(chats)
      .where(and(eq(chats.userId, input.userId), eq(chats.externalId, input.externalId)));
    const chatId = existing?.id ?? crypto.randomUUID();
    if (!existing) {
      await tx.insert(chats).values({
        id: chatId,
        externalId: input.externalId,
        userId: input.userId,
        title: input.title.slice(0, 120) || "Новый чат",
      });
    }

    await tx.delete(messages).where(and(eq(messages.chatId, chatId), eq(messages.userId, input.userId)));
    if (input.history.length === 0) return;

    const stored = input.history.map((message) => ({
      id: crypto.randomUUID(),
      chatId,
      userId: input.userId,
      role: message.role,
      parts: message.parts,
    }));
    await tx.insert(messages).values(stored);

    const assistant = [...stored].reverse().find((message) => message.role === "assistant");
    if (!assistant || input.sources.length === 0) return;
    await tx.insert(messageCitations).values(
      input.sources.map((source) => ({
        messageId: assistant.id,
        chunkId: source.chunkId,
        rank: source.n,
        score: source.score,
      })),
    );
  });
}
