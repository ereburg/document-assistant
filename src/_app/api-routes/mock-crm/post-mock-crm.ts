import { logger } from "@/server/observability/logger";
import { withRequest } from "@/server/observability/request-context";
import { jsonError } from "../lib/json-error";

export async function POST(request: Request) {
  return withRequest(request, async () => {
    const body = (await request.json().catch(() => null)) as { name?: unknown; contact?: unknown; summary?: unknown } | null;
    if (!body || typeof body.name !== "string" || typeof body.contact !== "string" || typeof body.summary !== "string") {
      return jsonError(400, "bad_request", "В заявке не хватает имени, контакта или сути");
    }
    const id = crypto.randomUUID();
    logger.info({ crm: "bitrix24-mock", id, name: body.name }, "mock crm accepted lead");
    return Response.json({ ok: true, crm: "bitrix24-mock", id });
  });
}
