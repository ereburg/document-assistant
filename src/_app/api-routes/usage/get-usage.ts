import { ensureDatabase } from "@/server/db/bootstrap";
import { usageSummary } from "@/server/llm/usage";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { withRequest } from "@/server/observability/request-context";
import { jsonError } from "../lib/json-error";
import { requireApiUser } from "../lib/require-api-user";

export async function GET(request: Request) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const auth = await requireApiUser(request);
    if (auth.response) return auth.response;
    const url = new URL(request.url);
    const raw = Number(url.searchParams.get("days") ?? "7");
    const days = raw === 1 || raw === 30 ? raw : 7;
    try {
      return Response.json(await usageSummary(auth.user.id, days));
    } catch (error) {
      logger.error(safeErrorFields(error), "usage summary failed");
      return jsonError(500, "usage_failed", "Не удалось посчитать расходы. Попробуйте ещё раз.");
    }
  });
}
