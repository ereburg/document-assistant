import { z } from "zod";
import { ensureDatabase } from "@/server/db/bootstrap";
import { readChat } from "@/server/rag/history";
import { withRequest } from "@/server/observability/request-context";
import { jsonError } from "../lib/json-error";
import { requireApiUser } from "../lib/require-api-user";

const paramsSchema = z.object({ id: z.string().min(1).max(200) });

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const auth = await requireApiUser(request);
    if (auth.response) return auth.response;
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return jsonError(400, "bad_id", "Некорректный идентификатор");
    const chat = await readChat(auth.user.id, decodeURIComponent(parsed.data.id));
    if (!chat) return jsonError(404, "not_found", "Чат не найден");
    return Response.json(chat);
  });
}
