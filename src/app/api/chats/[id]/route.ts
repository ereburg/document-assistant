import { boundedBody } from "@/lib/body";
import { chatDetail, chatId, renameChat } from "@/lib/contracts";
import { getDb } from "@/lib/db/client";
import { chats } from "@/lib/db/schema";
import { loadChat, ownedChat } from "@/lib/rag/persist";
import { getSessionId } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };
const missing = () => Response.json({ error: "Диалог не найден" }, { status: 404 });

export async function GET(_: Request, context: Context) {
  const { id } = await context.params;
  if (!chatId.safeParse(id).success) return missing();
  const chat = await loadChat(await getSessionId(), id);
  return chat
    ? Response.json(chatDetail.parse(chat), { headers: { "Cache-Control": "private, no-store" } })
    : missing();
}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  const body = await boundedBody(request, 4096)
    .then((r) => r.json())
    .catch(() => null);
  const title = renameChat.safeParse(body);
  if (!title.success) return Response.json({ error: "Проверьте название" }, { status: 400 });
  const result = await getDb()
    .update(chats)
    .set(title.data)
    .where(ownedChat(await getSessionId(), id));
  return result.rowCount ? Response.json(title.data) : missing();
}

export async function DELETE(_: Request, context: Context) {
  const { id } = await context.params;
  const result = await getDb()
    .delete(chats)
    .where(ownedChat(await getSessionId(), id));
  return result.rowCount ? new Response(null, { status: 204 }) : missing();
}
