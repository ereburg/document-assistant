import { ensureDatabase } from "@/server/db/bootstrap";
import { listChats } from "@/server/rag/history";
import { withRequest } from "@/server/observability/request-context";
import { requireApiUser } from "../lib/require-api-user";

export async function GET(request: Request) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const auth = await requireApiUser(request);
    if (auth.response) return auth.response;
    return Response.json({ chats: await listChats(auth.user.id) });
  });
}
