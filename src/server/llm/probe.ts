import type { LlmSettings, ServerProviderId } from "@/entities/llm-provider/model/settings";
import { allowProviderLoopback, assertFetchableUrl, guardedFetch } from "./safe-url";

export type ProbeResult = { ok: boolean; message: string; models?: string[] };

function failure(status: number) {
  if (status === 401 || status === 403) return "Ключ не принят";
  return "Не удалось подключиться";
}

async function fetchChecked(url: string, init: RequestInit, allowLoopback: boolean) {
  const response = await guardedFetch(allowLoopback)(url, { ...init, signal: AbortSignal.timeout(8_000) });
  return response;
}

function ollamaOrigin(baseURL: string) {
  const url = assertFetchableUrl(baseURL, allowProviderLoopback());
  url.pathname = "/api/tags";
  url.search = "";
  url.hash = "";
  return url.toString();
}

export async function probeProvider(provider: ServerProviderId, settings: LlmSettings): Promise<ProbeResult> {
  try {
    if (provider === "ollama" && settings.ollama) {
      const response = await fetchChecked(ollamaOrigin(settings.ollama.baseURL), {}, allowProviderLoopback());
      if (!response.ok) return { ok: false, message: failure(response.status) };
      const payload = (await response.json()) as { models?: Array<{ name?: string }> };
      const models = (payload.models ?? []).map((item) => item.name).filter((name): name is string => Boolean(name));
      return { ok: true, message: models.length > 0 ? `Подключение работает. Моделей: ${models.length}` : "Подключение работает", models };
    }
    if (provider === "openai-compatible" && settings.openaiCompatible) {
      const base = settings.openaiCompatible.baseURL.replace(/\/$/, "");
      const response = await fetchChecked(
        `${base}/models`,
        { headers: { Authorization: `Bearer ${settings.openaiCompatible.apiKey}` } },
        false,
      );
      if (!response.ok) return { ok: false, message: failure(response.status) };
      return { ok: true, message: "Подключение работает" };
    }
    if (provider === "yandex" && settings.yandex) {
      const response = await fetchChecked(
        "https://llm.api.cloud.yandex.net/v1/chat/completions",
        {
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
        },
        false,
      );
      if (!response.ok) return { ok: false, message: failure(response.status) };
      return { ok: true, message: "Подключение работает" };
    }
    if (provider === "gigachat" && settings.gigachat) {
      const authUrl = process.env.GIGACHAT_AUTH_URL?.trim() || "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";
      const scope = process.env.GIGACHAT_SCOPE?.trim() || "GIGACHAT_API_PERS";
      const response = await fetchChecked(
        authUrl,
        {
          method: "POST",
          headers: {
            Authorization: settings.gigachat.authKey.startsWith("Basic ") ? settings.gigachat.authKey : `Basic ${settings.gigachat.authKey}`,
            RqUID: crypto.randomUUID(),
            "content-type": "application/x-www-form-urlencoded",
            Accept: "application/json",
          },
          body: `scope=${encodeURIComponent(scope)}`,
        },
        false,
      );
      if (!response.ok) return { ok: false, message: failure(response.status) };
      return { ok: true, message: "Подключение работает" };
    }
    if (provider === "demo") return { ok: true, message: "Демо не требует ключа" };
    return { ok: false, message: provider === "ollama" ? "Укажите адрес в настройках" : "Укажите ключ в настройках" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/адрес|http|нельзя|недоступен|некорректн/i.test(message)) return { ok: false, message };
    return { ok: false, message: "Не удалось подключиться" };
  }
}
