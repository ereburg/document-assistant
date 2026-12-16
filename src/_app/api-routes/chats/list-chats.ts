import { ensureDatabase } from "@/server/db/bootstrap";
import { listChats } from "@/server/rag/history";
import { withRequest } from "@/server/observability/request-context";
import { getSessionId } from "@/server/session/get-session";

export async function GET(request: Request) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const sessionId = await getSessionId();
    return Response.json({ chats: await listChats(sessionId) });
  });
}
