import type { LlmSettings, ServerProviderId } from "@/entities/llm-provider/model/settings";
import {
  configuredOllamaBaseUrl,
  GIGACHAT_AUTH_URL,
  officialOpenAiCompatibleBaseUrl,
  ollamaTagsUrl,
  YANDEX_BASE_URL,
} from "./provider-endpoints";
import { guardedFetch } from "./safe-url";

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

export async function probeProvider(provider: ServerProviderId, settings: LlmSettings): Promise<ProbeResult> {
  try {
    if (provider === "ollama") {
      const baseURL = configuredOllamaBaseUrl();
      if (!baseURL) {
        return { ok: false, message: "Ollama доступна при локальном или самостоятельном запуске, когда на сервере задан OLLAMA_BASE_URL" };
      }
      const response = await fetchConfiguredOllama(ollamaTagsUrl(baseURL));
      if (!response.ok) return { ok: false, message: failure(response.status) };
      const payload = (await response.json()) as { models?: Array<{ name?: string }> };
      const models = (payload.models ?? []).map((item) => item.name).filter((name): name is string => Boolean(name));
      return { ok: true, message: models.length > 0 ? `Подключение работает. Моделей: ${models.length}` : "Подключение работает", models };
    }
    if (provider === "openai-compatible" && settings.openaiCompatible) {
      const base = officialOpenAiCompatibleBaseUrl(settings.openaiCompatible).replace(/\/$/, "");
      const response = await fetchOfficial(`${base}/models`, {
        headers: { Authorization: `Bearer ${settings.openaiCompatible.apiKey}` },
      });
      if (!response.ok) return { ok: false, message: failure(response.status) };
      return { ok: true, message: "Подключение работает" };
    }
    if (provider === "yandex" && settings.yandex) {
      const response = await fetchOfficial(`${YANDEX_BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Api-Key ${settings.yandex.apiKey}`,
          "content-type": "application/json",
          "x-folder-id": settings.yandex.folderId,
        },
        body: JSON.stringify({
          model: `gpt://${settings.yandex.folderId}/${settings.yandex.model}`,
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 1,
        }),
      });
      if (!response.ok) return { ok: false, message: failure(response.status) };
      return { ok: true, message: "Подключение работает" };
    }
    if (provider === "gigachat" && settings.gigachat) {
      const scope = process.env.GIGACHAT_SCOPE?.trim() || "GIGACHAT_API_PERS";
      const response = await fetchOfficial(GIGACHAT_AUTH_URL, {
        method: "POST",
        headers: {
          Authorization: settings.gigachat.authKey.startsWith("Basic ") ? settings.gigachat.authKey : `Basic ${settings.gigachat.authKey}`,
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
    const message = error instanceof Error ? error.message : "";
    if (/адрес|http|нельзя|недоступен|некорректн/i.test(message)) return { ok: false, message };
    return { ok: false, message: "Не удалось подключиться" };
  }
}
