import { demoPolicy } from "@/server/config/demo-mode";
import { isFreeChatModel } from "@/server/llm/profiles";
import { z } from "zod";
import {
  byokProviderIds,
  deleteByokSettings,
  emptyByokSettings,
  listByokSettings,
  saveByokSettings,
  DemoReadonlyError,
} from "@/server/byok/store";
import { BodyTooLargeError, readBodyLimited } from "@/server/http/read-body";
import { takeActorRateLimit } from "@/server/rate-limit/pg-rate-limit";
import { jsonError, rateLimitedError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

const saveSchema = z.object({
  providerId: z.enum(byokProviderIds),
  apiKey: z.string().trim().min(8).max(2000),
  defaultModel: z.string().trim().min(1).max(120).optional(),
  extraConfig: z
    .object({
      folderId: z.string().trim().min(1).max(120).optional(),
    })
    .optional(),
});

const disabled = () => jsonError(403, "keys_disabled", "Личные ключи отключены.");
const demoReadonly = () => jsonError(403, "demo_readonly", "Демо-аккаунт не может управлять своими ключами.");

export const GET = withApiUser(async (_request, user) => {
  if (!demoPolicy().personalKeys) return disabled();
  const providers = user.isDemo ? emptyByokSettings() : await listByokSettings(user.id);
  return Response.json({ providers });
});

export const PUT = withApiUser(async (request, user) => {
  if (!demoPolicy().personalKeys) return disabled();
  if (user.isDemo) return demoReadonly();
  const limited = await takeActorRateLimit(request.headers, user.id, "settings_write");
  if (!limited.ok) return rateLimitedError(limited.retryAfterSeconds, limited.message);
  let payload: unknown = null;
  try {
    payload = JSON.parse(new TextDecoder().decode(await readBodyLimited(request, 16_000)));
  } catch (error) {
    if (error instanceof BodyTooLargeError)
      return jsonError(413, "payload_too_large", "Слишком длинный запрос.");
    return jsonError(400, "bad_request", "Проверьте поля подключения");
  }
  const parsed = saveSchema.safeParse(payload);
  if (!parsed.success) return jsonError(400, "bad_request", "Проверьте поля подключения");
  if (
    parsed.data.providerId === "openrouter" &&
    parsed.data.defaultModel &&
    !isFreeChatModel(parsed.data.defaultModel)
  )
    return jsonError(
      400,
      "bad_request",
      "Доступны только разрешённые бесплатные модели. Оставьте поле модели пустым для автоматического выбора.",
    );
  try {
    const saved = await saveByokSettings({
      userId: user.id,
      providerId: parsed.data.providerId,
      apiKey: parsed.data.apiKey,
      defaultModel: parsed.data.defaultModel,
      extraConfig: parsed.data.extraConfig?.folderId ? { folderId: parsed.data.extraConfig.folderId } : {},
      isDemo: user.isDemo,
    });
    return Response.json(saved);
  } catch (error) {
    if (error instanceof DemoReadonlyError) return demoReadonly();
    return jsonError(400, "bad_request", "Не удалось сохранить ключ");
  }
});

export const DELETE = withApiUser(async (request, user) => {
  if (!demoPolicy().personalKeys) return disabled();
  if (user.isDemo) return demoReadonly();
  const limited = await takeActorRateLimit(request.headers, user.id, "settings_write");
  if (!limited.ok) return rateLimitedError(limited.retryAfterSeconds, limited.message);
  const url = new URL(request.url);
  const providerId = url.searchParams.get("providerId") ?? "";
  try {
    const removed = await deleteByokSettings(user.id, providerId, user.isDemo);
    if (!removed) return jsonError(404, "not_found", "Ключ не найден");
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof DemoReadonlyError) return demoReadonly();
    throw error;
  }
});
