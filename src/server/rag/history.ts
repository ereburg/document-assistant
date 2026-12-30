import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import type { ChatSummaryDto } from "@/entities/chat";
import { z } from "zod";
import { loadChat } from "./persist";
import { getDb } from "@/server/db/client";
import { chats } from "@/server/db/schema";

const cursorSchema = z.tuple([z.iso.datetime({ precision: 6 }), z.uuid()]);
const pageSize = 50;

export function parseCursor(value: string) {
  if (value.length > 160) return null;
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString()));
  } catch {
    return null;
  }
}

export async function listChats(
  userId: string,
  query: string,
  cursor: ReturnType<typeof parseCursor>,
  space?: "examples" | "personal" | "legacy",
): Promise<{ chats: ChatSummaryDto[]; nextCursor: string | null }> {
  // Keep PostgreSQL microseconds in the cursor. JS Date would round tied rows.
  const rows = await getDb()
    .select({
      id: chats.id,
      externalId: chats.externalId,
      title: chats.title,
      createdAt: chats.createdAt,
      updatedAt: chats.updatedAt,
      stamp: sql<string>`to_char(${chats.updatedAt} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(chats)
    .where(
      and(
        eq(chats.userId, userId),
        space ? eq(chats.space, space) : undefined,
        cursor
          ? sql`(${chats.updatedAt},${chats.id}) < (${cursor[0]}::timestamptz,${cursor[1]}::uuid)`
          : undefined,
        // C-locale databases do not always lowercase Cyrillic.
        query
          ? sql`strpos(lower(translate(${chats.title},'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ','абвгдеёжзийклмнопрстуфхцчшщъыьэюя')), ${query.toLowerCase()})>0`
          : undefined,
      ),
    )
    .orderBy(desc(chats.updatedAt), desc(chats.id))
    .limit(pageSize + 1);
  const last = rows[pageSize - 1];
  const nextCursor =
    rows.length > pageSize ? Buffer.from(JSON.stringify([last.stamp, last.id])).toString("base64url") : null;
  return {
    chats: rows.slice(0, pageSize).map(({ id, externalId, title, createdAt, updatedAt }) => ({
      id,
      externalId,
      title,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    })),
    nextCursor,
  };
}

export async function readChat(userId: string, externalId: string) {
  const row = await loadChat(userId, externalId);
  if (!row) return null;
  const { id, title, createdAt } = row.chat;
  return {
    space: row.chat.space,
    chat: { id, title, externalId, createdAt: createdAt.toISOString() },
    messages: row.messages,
  };
}
