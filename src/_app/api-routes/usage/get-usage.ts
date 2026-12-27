import { usageSummary } from "@/server/llm/usage";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { jsonError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

export const GET = withApiUser(async (request, user) => {
  const url = new URL(request.url);
  const raw = Number(url.searchParams.get("days") ?? "7");
  const days = raw === 1 || raw === 30 ? raw : 7;
  try {
    const summary = await usageSummary(user.id, days, !url.searchParams.has("days"));
    const today = days === 1 ? summary : await usageSummary(user.id, 1);
    return Response.json({
      ...summary,
      todayBreakdown: { byKind: today.byKind, byProvider: today.byProvider },
    });
  } catch (error) {
    logger.error(safeErrorFields(error), "usage summary failed");
    return jsonError(500, "usage_failed", "Не удалось посчитать расходы. Попробуйте ещё раз.");
  }
});
