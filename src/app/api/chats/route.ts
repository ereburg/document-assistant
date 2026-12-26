import { chatList } from "@/lib/contracts";
import { listChats } from "@/lib/rag/persist";
import { getSessionId } from "@/lib/session";

export async function GET() {
  const rows = await listChats(await getSessionId());
  return Response.json(chatList.parse(rows), { headers: { "Cache-Control": "private, no-store" } });
}
