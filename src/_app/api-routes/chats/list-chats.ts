import { jsonError } from "../lib/json-error";
import { listChats, parseCursor } from "@/server/rag/history";
import { withApiUser } from "../lib/require-api-user";

export const GET = withApiUser(async (request, user) => {
  const params = new URL(request.url).searchParams;
  const space = params.get("space");
  if (space !== null && space !== "examples" && space !== "personal" && space !== "legacy")
    return jsonError(400, "bad_request", "Неизвестный раздел.");
  const raw = params.get("cursor");
  const cursor = raw ? parseCursor(raw) : null;
  const query = params.get("q")?.trim() ?? "";
  if ((raw !== null && !cursor) || query.length > 120)
    return jsonError(400, "bad_request", "Проверьте параметры поиска.");
  return Response.json(await listChats(user.id, query, cursor, space ?? undefined));
});
