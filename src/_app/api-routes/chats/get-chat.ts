import { z } from "zod";
import { ensureDatabase } from "@/server/db/bootstrap";
import { readChat } from "@/server/rag/history";
import { withRequest } from "@/server/observability/request-context";
import { getSessionId } from "@/server/session/get-session";
import { jsonError } from "../lib/json-error";

const paramsSchema = z.object({ id: z.string().min(1).max(200) });

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
    const sessionId = await getSessionId();
    const chat = await readChat(sessionId, decodeURIComponent(parsed.data.id));
    if (!chat) return jsonError(404, "not_found", "Чат не найден");
    return Response.json(chat);
  });
}
