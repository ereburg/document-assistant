import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { DEMO_SESSION_ID } from "@/lib/db/constants";
import { chats, chunks, documents, messageCitations, messages } from "@/lib/db/schema";
import { parseCitations } from "./citations";
import type { ChatUIMessage, CitationSource } from "./types";

export function ownedChat(sessionId: string, externalId: string) {
  return and(eq(chats.sessionId, sessionId), eq(chats.externalId, externalId));
}

export async function listChats(sessionId: string) {
  const rows = await getDb()
    .select({
      id: chats.externalId,
      title: chats.title,
      updatedAt: chats.updatedAt,
    })
    .from(chats)
    .where(eq(chats.sessionId, sessionId))
    .orderBy(desc(chats.updatedAt), desc(chats.id));
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
}

export async function loadChat(sessionId: string, externalId: string) {
  return getDb().transaction(
    async (tx) => {
      const [chat] = await tx.select().from(chats).where(ownedChat(sessionId, externalId));
      if (!chat) return null;
      const rows = await tx
        .select()
        .from(messages)
        .where(eq(messages.chatId, chat.id))
        .orderBy(asc(messages.position));
      const links = await tx
        .select({
          messageId: messages.id,
          n: messageCitations.rank,
          score: messageCitations.score,
          chunkId: chunks.id,
          documentId: documents.id,
          documentTitle: documents.title,
          heading: chunks.heading,
          page: chunks.page,
          content: chunks.content,
          flagged: chunks.injectionFlag,
        })
        .from(messages)
        .innerJoin(messageCitations, eq(messageCitations.messageId, messages.id))
        .innerJoin(chunks, eq(messageCitations.chunkId, chunks.id))
        .innerJoin(documents, eq(chunks.documentId, documents.id))
        .where(
          and(
            eq(messages.chatId, chat.id),
            eq(documents.status, "ready"),
            inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]),
          ),
        )
        .orderBy(asc(messageCitations.rank));
      const byMessage = new Map<string, CitationSource[]>();
      for (const { messageId, ...source } of links) {
        const group = byMessage.get(messageId) ?? [];
        group.push(source);
        byMessage.set(messageId, group);
      }
      const history = rows.map((row): ChatUIMessage => {
        const sources = byMessage.get(row.id) ?? [];
        const missing = row.citedRanks.filter((rank) => !sources.some((source) => source.n === rank));
        const parts = row.parts.filter((part) => part.type !== "data-citations");
        const message: ChatUIMessage = {
          id: row.clientId,
          role: row.role === "user" ? "user" : "assistant",
          parts,
          metadata: row.metadata ?? undefined,
        };
        if (sources.length) message.parts.push({ type: "data-citations", data: sources });
        if (missing.length) message.metadata = { ...message.metadata, missingSources: missing };
        return message;
      });
      return { id: externalId, title: chat.title, messages: history };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export class ChatConflict extends Error {}

export async function persistChat(input: {
  externalId: string;
  sessionId: string;
  title: string;
  previousId: string | null;
  history: ChatUIMessage[];
  sources: CitationSource[];
}) {
  const { sessionId, externalId, history } = input;
  if (!history.length) return;
  await getDb().transaction(async (tx) => {
    if (!input.previousId) {
      await tx
        .insert(chats)
        .values({
          externalId,
          sessionId,
          title: input.title.slice(0, 120) || "Новый чат",
        })
        .onConflictDoNothing();
    }
    const [chat] = await tx.select().from(chats).where(ownedChat(sessionId, externalId)).for("update");
    if (!chat) throw new ChatConflict();
    const previous = await tx
      .select({ id: messages.id, clientId: messages.clientId })
      .from(messages)
      .where(eq(messages.chatId, chat.id))
      .orderBy(asc(messages.position));
    if ((previous.at(-1)?.clientId ?? null) !== input.previousId) throw new ChatConflict();
    if (previous.some((row, i) => row.clientId !== history[i]?.id)) throw new ChatConflict();

    // A tool approval continues the last assistant message under its existing ID.
    const start = previous.length === history.length ? history.length - 1 : previous.length;
    for (let position = start; position < history.length; position++) {
      const message = history[position];
      const parts = message.parts.filter((part) => part.type !== "data-citations");
      const text = parts
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("");
      const used =
        message.role === "assistant" && position === history.length - 1
          ? parseCitations(text, input.sources).used
          : [];
      const values = { parts, metadata: message.metadata ?? null, citedRanks: used.map((s) => s.n) };
      const prior = previous[position];
      const messageId = prior?.id ?? crypto.randomUUID();
      if (prior) {
        await tx.update(messages).set(values).where(eq(messages.id, messageId));
        await tx.delete(messageCitations).where(eq(messageCitations.messageId, messageId));
      } else {
        await tx.insert(messages).values({
          ...values,
          id: messageId,
          chatId: chat.id,
          role: message.role,
          position,
          clientId: message.id,
        });
      }
      if (!used.length) continue;
      const available = await tx
        .select({ id: chunks.id })
        .from(chunks)
        .innerJoin(documents, eq(documents.id, chunks.documentId))
        .where(
          and(
            inArray(
              chunks.id,
              used.map((s) => s.chunkId),
            ),
            eq(documents.status, "ready"),
            inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]),
          ),
        )
        .for("key share");
      const links = used.filter((s) => available.some((row) => row.id === s.chunkId));
      if (links.length)
        await tx.insert(messageCitations).values(
          links.map((s) => ({
            messageId,
            chunkId: s.chunkId,
            rank: s.n,
            score: s.score,
          })),
        );
    }
    await tx
      .update(chats)
      .set({ updatedAt: sql`clock_timestamp()` })
      .where(eq(chats.id, chat.id));
  });
}
