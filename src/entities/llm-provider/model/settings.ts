import { z } from "zod";

export const providerIds = ["demo", "yandex", "gigachat", "openai-compatible", "ollama"] as const;
export type ServerProviderId = (typeof providerIds)[number];

export const openaiCompatibleEndpointIds = ["openai", "openrouter"] as const;
export type OpenAiCompatibleEndpointId = (typeof openaiCompatibleEndpointIds)[number];

const httpUrl = z
  .string()
  .trim()
  .url()
  .max(300)
  .refine(
    (value) => value.startsWith("http://") || value.startsWith("https://"),
    "Нужен адрес http или https",
  );

export const llmSettingsSchema = z
  .object({
    ollama: z
      .object({
        // Accepted only so old browser payloads still parse. The server never fetches this URL.
        baseURL: httpUrl.optional(),
        model: z.string().trim().min(1).max(120).optional(),
      })
      .optional(),
    openaiCompatible: z
      .object({
        endpoint: z.enum(openaiCompatibleEndpointIds).optional(),
        // Accepted only so old browser payloads still parse. The server maps known hosts and ignores the rest.
        baseURL: httpUrl.optional(),
        apiKey: z.string().trim().min(1).max(500),
        model: z.string().trim().min(1).max(120),
      })
      .optional(),
    yandex: z
      .object({
        apiKey: z.string().trim().min(1).max(500),
        folderId: z.string().trim().min(1).max(120),
        model: z.string().trim().min(1).max(120),
      })
      .optional(),
    gigachat: z
      .object({
        authKey: z.string().trim().min(1).max(2000),
        model: z.string().trim().min(1).max(120),
      })
      .optional(),
  })
  .strict();

export type LlmSettings = z.infer<typeof llmSettingsSchema>;

export function officialEndpointFromSettings(
  settings: LlmSettings["openaiCompatible"],
): OpenAiCompatibleEndpointId {
  if (settings?.endpoint === "openai" || settings?.endpoint === "openrouter") return settings.endpoint;
  if (settings?.baseURL) {
    try {
      if (new URL(settings.baseURL).hostname === "api.openai.com") return "openai";
    } catch {
      return "openrouter";
    }
  }
  return "openrouter";
}

export type EnvProviderFlags = {
  yandex: boolean;
  gigachat: boolean;
  openaiCompatible: boolean;
  ollama: boolean;
};

export type ProviderResolution =
  | { ok: true; id: ServerProviderId; source: "client" | "env" | "demo" }
  | { ok: false; message: string };

const clientOrder = ["yandex", "gigachat", "openai-compatible"] as const;

export function providerHint(id: ServerProviderId) {
  if (id === "ollama") return "Ollama доступна при локальном или самостоятельном запуске";
  if (id === "demo") return undefined;
  return "Укажите ключ в настройках";
}

export function isClientReady(settings: LlmSettings | null | undefined, id: ServerProviderId) {
  if (!settings) return false;
  if (id === "ollama") return false;
  if (id === "openai-compatible")
    return Boolean(settings.openaiCompatible?.apiKey && settings.openaiCompatible.model);
  if (id === "yandex")
    return Boolean(settings.yandex?.apiKey && settings.yandex.folderId && settings.yandex.model);
  if (id === "gigachat") return Boolean(settings.gigachat?.authKey && settings.gigachat.model);
  return false;
}

function isEnvReady(env: EnvProviderFlags, id: ServerProviderId) {
  if (id === "yandex") return env.yandex;
  if (id === "gigachat") return env.gigachat;
  if (id === "openai-compatible") return env.openaiCompatible;
  if (id === "ollama") return env.ollama;
  return false;
}

export function resolveProviderChoice(
  requested: string | null | undefined,
  env: EnvProviderFlags,
  client: LlmSettings | null | undefined,
): ProviderResolution {
  const ask = !requested || requested === "auto" ? "auto" : requested;
  if (ask === "demo") return { ok: true, id: "demo", source: "demo" };
  if (ask !== "auto") {
    if (!providerIds.includes(ask as ServerProviderId))
      return { ok: false, message: "Неизвестный провайдер" };
    const id = ask as ServerProviderId;
    if (isClientReady(client, id)) return { ok: true, id, source: "client" };
    if (isEnvReady(env, id)) return { ok: true, id, source: "env" };
    return { ok: false, message: providerHint(id) ?? "Провайдер не настроен" };
  }
  for (const id of clientOrder) {
    if (isClientReady(client, id)) return { ok: true, id, source: "client" };
  }
  for (const id of ["yandex", "gigachat", "openai-compatible"] as const) {
    if (isEnvReady(env, id)) return { ok: true, id, source: "env" };
  }
  if (env.ollama) return { ok: true, id: "ollama", source: "env" };
  return { ok: true, id: "demo", source: "demo" };
}
