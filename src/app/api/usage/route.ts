import { usageResponse } from "@/lib/contracts";
import { usageSummary } from "@/lib/llm/usage";
import { getSessionId } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const sessionId = await getSessionId();
  return Response.json(usageResponse.parse(await usageSummary(sessionId)));
}
