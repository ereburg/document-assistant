import "server-only";
import { isFreeChatModel } from "./profiles";

import {
  configuredOllamaBaseUrl,
  GIGACHAT_AUTH_URL,
  OPENAI_BASE_URL,
  OPENROUTER_BASE_URL,
  ollamaTagsUrl,
  YANDEX_BASE_URL,
} from "./provider-endpoints";
import { guardedFetch } from "./safe-url";
import { sanitizeUpstreamError } from "./sanitize-error";

export type ProbeInput = {
  apiKey?: string;
  defaultModel?: string;
  extraConfig?: Record<string, string>;
};

export type ProbeResult = { ok: boolean; message: string; models?: string[] };

function failure(status: number) {
  if (status === 401 || status === 403) return "Ключ не принят";
  return "Не удалось подключиться";
}

async function fetchOfficial(url: string, init: RequestInit = {}) {
  return guardedFetch(false)(url, { ...init, signal: AbortSignal.timeout(8_000) });
}

async function fetchConfiguredOllama(url: string) {
  return fetch(url, { signal: AbortSignal.timeout(8_000), redirect: "error" });
}

export async function probeProvider(provider: string, input: ProbeInput = {}): Promise<ProbeResult> {
  try {
    if (provider === "ollama") {
      const baseURL = configuredOllamaBaseUrl();
      if (!baseURL) {
        return {
          ok: false,
          message:
            "Ollama доступна при локальном или самостоятельном запуске, когда на сервере задан OLLAMA_BASE_URL",
        };
      }
      const response = await fetchConfiguredOllama(ollamaTagsUrl(baseURL));
      if (!response.ok) return { ok: false, message: failure(response.status) };
      const payload = (await response.json()) as { models?: Array<{ name?: string }> };
      const models = (payload.models ?? [])
        .map((item) => item.name)
        .filter((name): name is string => Boolean(name));
      return {
        ok: true,
        message:
          models.length > 0 ? `Подключение работает. Моделей: ${models.length}` : "Подключение работает",
        models,
      };
    }
    if (provider === "openai" || provider === "openrouter" || provider === "openai-compatible") {
      if (!input.apiKey) return { ok: false, message: "Укажите ключ в настройках" };
      if (provider !== "openai" && input.defaultModel && !isFreeChatModel(input.defaultModel))
        return { ok: false, message: "Выберите бесплатную модель или оставьте поле пустым." };
      const base = (provider === "openai" ? OPENAI_BASE_URL : OPENROUTER_BASE_URL).replace(/\/$/, "");
      const response = await fetchOfficial(`${base}/${provider === "openai" ? "models" : "key"}`, {
        headers: { Authorization: `Bearer ${input.apiKey}` },
      });
      if (!response.ok) return { ok: false, message: failure(response.status) };
      return { ok: true, message: "Подключение работает" };
    }
    if (provider === "yandex") {
      const folderId = input.extraConfig?.folderId;
      if (!input.apiKey || !folderId) return { ok: false, message: "Укажите ключ в настройках" };
      const model = input.defaultModel || "yandexgpt/latest";
      const response = await fetchOfficial(`${YANDEX_BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Api-Key ${input.apiKey}`,
          "content-type": "application/json",
          "x-folder-id": folderId,
        },
        body: JSON.stringify({
          model: `gpt://${folderId}/${model}`,
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 1,
        }),
      });
      if (!response.ok) return { ok: false, message: failure(response.status) };
      return { ok: true, message: "Подключение работает" };
    }
    if (provider === "gigachat") {
      if (!input.apiKey) return { ok: false, message: "Укажите ключ в настройках" };
      const scope = process.env.GIGACHAT_SCOPE?.trim() || "GIGACHAT_API_PERS";
      const response = await fetchOfficial(GIGACHAT_AUTH_URL, {
        method: "POST",
        headers: {
          Authorization: input.apiKey.startsWith("Basic ") ? input.apiKey : `Basic ${input.apiKey}`,
          RqUID: crypto.randomUUID(),
          "content-type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: `scope=${encodeURIComponent(scope)}`,
      });
      if (!response.ok) return { ok: false, message: failure(response.status) };
      return { ok: true, message: "Подключение работает" };
    }
    if (provider === "demo") return { ok: true, message: "Демо не требует ключа" };
    return { ok: false, message: "Укажите ключ в настройках" };
  } catch (error) {
    return { ok: false, message: sanitizeUpstreamError(error).message };
  }
}
