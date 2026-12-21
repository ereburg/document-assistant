import { z } from "zod";
import { readChat } from "@/server/rag/history";
import { jsonError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

const paramsSchema = z.object({ id: z.string().min(1).max(200) });

export const GET = withApiUser(async (_request, user, context: { params: Promise<{ id: string }> }) => {
  const parsed = paramsSchema.safeParse(await context.params);
  if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
  const chat = await readChat(user.id, decodeURIComponent(parsed.data.id));
  if (!chat) return jsonError(404, "not_found", "Чат не найден");
  return Response.json(chat);
});
