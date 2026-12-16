import { llmSettingsSchema, providerIds } from "@/entities/llm-provider/model/settings";
import { probeProvider } from "@/server/llm/probe";
import { withRequest } from "@/server/observability/request-context";
import { z } from "zod";
import { jsonError } from "../lib/json-error";

const bodySchema = z.object({
  provider: z.enum(providerIds),
  settings: llmSettingsSchema,
});

export async function POST(request: Request) {
  return withRequest(request, async () => {
    const payload = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(payload);
    if (!parsed.success) return jsonError(400, "bad_request", "Проверьте поля подключения");
    const result = await probeProvider(parsed.data.provider, parsed.data.settings);
    return Response.json(result);
  });
}
