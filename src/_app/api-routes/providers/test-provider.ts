import { z } from "zod";
import { byokProviderIds, DemoReadonlyError, readByokSecret } from "@/server/byok/store";
import { BodyTooLargeError, readBodyLimited } from "@/server/http/read-body";
import { probeProvider } from "@/server/llm/probe";
import { sanitizeUpstreamError } from "@/server/llm/sanitize-error";
import { takeActorRateLimit } from "@/server/rate-limit/pg-rate-limit";
import { jsonError, rateLimitedError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

const bodySchema = z.object({
  provider: z.enum(["demo", "ollama", ...byokProviderIds]),
  apiKey: z.string().trim().min(8).max(2000).optional(),
  defaultModel: z.string().trim().min(1).max(120).optional(),
  extraConfig: z.record(z.string(), z.string()).optional(),
});

export const POST = withApiUser(async (request, user) => {
  const limited = await takeActorRateLimit(request.headers, user.id, "providers_test");
  if (!limited.ok) return rateLimitedError(limited.retryAfterSeconds, limited.message);
  let payload: unknown = null;
  try {
    payload = JSON.parse(new TextDecoder().decode(await readBodyLimited(request, 32_000)));
  } catch (error) {
    if (error instanceof BodyTooLargeError)
      return jsonError(413, "payload_too_large", "Слишком длинный запрос.");
    return jsonError(400, "bad_request", "Проверьте поля подключения");
  }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) return jsonError(400, "bad_request", "Проверьте поля подключения");
  if (user.isDemo && parsed.data.provider !== "demo" && parsed.data.provider !== "ollama") {
    return jsonError(403, "demo_readonly", "Демо-аккаунт не может проверять свои ключи.");
  }
  try {
    const stored =
      parsed.data.provider === "demo" || parsed.data.provider === "ollama"
        ? null
        : await readByokSecret(user.id, parsed.data.provider, user.isDemo);
    const apiKey = parsed.data.apiKey ?? stored?.apiKey;
    const defaultModel = parsed.data.defaultModel ?? stored?.defaultModel ?? undefined;
    const extraConfig = parsed.data.extraConfig ?? stored?.extraConfig ?? {};
    const result = await probeProvider(parsed.data.provider, {
      apiKey,
      defaultModel,
      extraConfig,
    });
    return Response.json({
      ok: result.ok,
      message: result.message,
    });
  } catch (error) {
    if (error instanceof DemoReadonlyError)
      return jsonError(403, "demo_readonly", "Демо-аккаунт не может проверять свои ключи.");
    const sanitized = sanitizeUpstreamError(error);
    return jsonError(sanitized.status, sanitized.code, sanitized.message);
  }
});
