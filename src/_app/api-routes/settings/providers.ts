import { z } from "zod";
import { byokProviderIds, deleteByokSettings, listByokSettings, saveByokSettings } from "@/server/byok/store";
import { BodyTooLargeError, readBodyLimited } from "@/server/http/read-body";
import { jsonError } from "../lib/json-error";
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

export const GET = withApiUser(async (_request, user) => {
  const providers = await listByokSettings(user.id);
  return Response.json({ providers });
});

export const PUT = withApiUser(async (request, user) => {
  let payload: unknown = null;
  try {
    payload = JSON.parse(new TextDecoder().decode(await readBodyLimited(request, 16_000)));
  } catch (error) {
    if (error instanceof BodyTooLargeError) return jsonError(413, "payload_too_large", "Слишком длинный запрос.");
    return jsonError(400, "bad_request", "Проверьте поля подключения");
  }
  const parsed = saveSchema.safeParse(payload);
  if (!parsed.success) return jsonError(400, "bad_request", "Проверьте поля подключения");
  try {
    const saved = await saveByokSettings({
      userId: user.id,
      providerId: parsed.data.providerId,
      apiKey: parsed.data.apiKey,
      defaultModel: parsed.data.defaultModel,
      extraConfig: parsed.data.extraConfig?.folderId ? { folderId: parsed.data.extraConfig.folderId } : {},
    });
    return Response.json(saved);
  } catch {
    return jsonError(400, "bad_request", "Не удалось сохранить ключ");
  }
});

export const DELETE = withApiUser(async (request, user) => {
  const url = new URL(request.url);
  const providerId = url.searchParams.get("providerId") ?? "";
  const removed = await deleteByokSettings(user.id, providerId);
  if (!removed) return jsonError(404, "not_found", "Ключ не найден");
  return Response.json({ ok: true });
});
