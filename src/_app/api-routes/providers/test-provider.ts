import { llmSettingsSchema, providerIds } from "@/entities/llm-provider/model/settings";
import { BodyTooLargeError, readBodyLimited } from "@/server/http/read-body";
import { probeProvider } from "@/server/llm/probe";
import { withRequest } from "@/server/observability/request-context";
import { takeVisitorBudget, visitorAddressKey } from "@/server/session/visitor-budget";
import { z } from "zod";
import { jsonError } from "../lib/json-error";
import { requireApiUser } from "../lib/require-api-user";

const bodySchema = z.object({
  provider: z.enum(providerIds),
  settings: llmSettingsSchema,
});

export async function POST(request: Request) {
  return withRequest(request, async () => {
    const auth = await requireApiUser(request);
    if (auth.response) return auth.response;
    const budget = takeVisitorBudget(visitorAddressKey(request.headers), "probe");
    if (!budget.ok) return jsonError(429, "rate_limit", budget.message);
    let payload: unknown = null;
    try {
      payload = JSON.parse(new TextDecoder().decode(await readBodyLimited(request, 32_000)));
    } catch (error) {
      if (error instanceof BodyTooLargeError) return jsonError(413, "payload_too_large", "Слишком длинный запрос.");
      return jsonError(400, "bad_request", "Проверьте поля подключения");
    }
    const parsed = bodySchema.safeParse(payload);
    if (!parsed.success) return jsonError(400, "bad_request", "Проверьте поля подключения");
    const result = await probeProvider(parsed.data.provider, parsed.data.settings);
    return Response.json(result);
  });
}
