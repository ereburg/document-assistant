import { BodyTooLargeError, readBodyLimited } from "@/server/http/read-body";
import { leadBodyIsSigned } from "@/server/leads/lead-signature";
import { logger } from "@/server/observability/logger";
import { withRequest } from "@/server/observability/request-context";
import { getSessionId } from "@/server/session/get-session";
import { takeVisitorBudget, visitorAddressKey } from "@/server/session/visitor-budget";
import { jsonError } from "../lib/json-error";

export async function POST(request: Request) {
  return withRequest(request, async () => {
    const sessionId = await getSessionId();
    const address = visitorAddressKey(request.headers);
    const byAddress = takeVisitorBudget(address, "lead");
    if (!byAddress.ok) return jsonError(429, "rate_limit", byAddress.message);
    const bySession = takeVisitorBudget(`session:${sessionId}`, "lead");
    if (!bySession.ok) return jsonError(429, "rate_limit", bySession.message);
    type LeadBody = { name?: unknown; contact?: unknown; summary?: unknown };
    let body: LeadBody | null = null;
    try {
      const text = new TextDecoder().decode(await readBodyLimited(request, 32_000));
      if (!leadBodyIsSigned(text, request.headers.get("x-lead-signature"))) {
        return jsonError(403, "forbidden", "Заявку принимает только само приложение.");
      }
      body = JSON.parse(text) as LeadBody;
    } catch (error) {
      if (error instanceof BodyTooLargeError) return jsonError(413, "payload_too_large", "Слишком длинный запрос.");
      return jsonError(400, "bad_request", "В заявке не хватает имени, контакта или сути");
    }
    if (!body || typeof body.name !== "string" || typeof body.contact !== "string" || typeof body.summary !== "string") {
      return jsonError(400, "bad_request", "В заявке не хватает имени, контакта или сути");
    }
    const id = crypto.randomUUID();
    logger.info({ crm: "bitrix24-mock", id, name: body.name }, "mock crm accepted lead");
    return Response.json({ ok: true, crm: "bitrix24-mock", id });
  });
}
