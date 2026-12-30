import { getDb } from "@/server/db/client";
import { chats } from "@/server/db/schema";
import { ownedChat } from "@/server/rag/persist";
import { renameChat } from "@/entities/chat";
import { z } from "zod";
import { and, ne } from "drizzle-orm";
import { readChat } from "@/server/rag/history";
import { jsonError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

const paramsSchema = z.object({ id: z.string().min(1).max(200) });

export const GET = withApiUser(async (_request, user, context: { params: Promise<{ id: string }> }) => {
  const parsed = paramsSchema.safeParse(await context.params);
  if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
  const chat = await readChat(user.id, decodeURIComponent(parsed.data.id));
  if (!chat) return jsonError(404, "not_found", "Чат не найден");
  return Response.json({ ...chat, id: chat.chat.externalId, title: chat.chat.title });
});

export const PATCH = withApiUser(async (request, user, context: { params: Promise<{ id: string }> }) => {
  const parsed = renameChat.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "bad_title", "Укажите название диалога");
  const [row] = await getDb()
    .update(chats)
    .set({ title: parsed.data.title, updatedAt: new Date() })
    .where(and(ownedChat(user.id, (await context.params).id), ne(chats.space, "legacy")))
    .returning({ title: chats.title });
  return row ? Response.json(row) : jsonError(404, "not_found", "Чат не найден");
});
export const DELETE = withApiUser(async (_request, user, context: { params: Promise<{ id: string }> }) => {
  const result = await getDb()
    .delete(chats)
    .where(ownedChat(user.id, (await context.params).id));
  return result.rowCount ? Response.json({ ok: true }) : jsonError(404, "not_found", "Чат не найден");
});
