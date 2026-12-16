import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import type { Env } from "@/server/config/env";
import { getEnv } from "@/server/config/env";

export const providerIds = ["demo", "yandex", "gigachat", "openai-compatible", "ollama"] as const;
export type ProviderId = (typeof providerIds)[number];

export type ProviderInfo = {
  id: ProviderId;
  label: string;
  configured: boolean;
  supportsTools: boolean;
  supportsUsage: boolean;
};

export type ChatModel = {
  providerId: ProviderId;
  modelId: string;
  model: LanguageModel | null;
  supportsTools: boolean;
  supportsUsage: boolean;
};

type TokenCache = { token: string; expiresAt: number };
let gigachatCache: TokenCache | null = null;

function demoModel(): ChatModel {
  return { providerId: "demo", modelId: "demo", model: null, supportsTools: true, supportsUsage: true };
}

export function listProviders(env: Env = getEnv()): ProviderInfo[] {
  return [
    {
      id: "demo",
      label: "Демо",
      configured: true,
      supportsTools: true,
      supportsUsage: true,
    },
    {
      id: "yandex",
      label: "YandexGPT",
      configured: Boolean(env.YANDEX_API_KEY && env.YANDEX_FOLDER_ID),
      supportsTools: true,
      supportsUsage: true,
    },
    {
      id: "gigachat",
      label: "GigaChat",
      configured: Boolean(env.GIGACHAT_AUTH_KEY),
      supportsTools: true,
      supportsUsage: true,
    },
    {
      id: "openai-compatible",
      label: "OpenAI-compatible",
      configured: Boolean(env.OPENAI_COMPATIBLE_API_KEY && env.OPENAI_COMPATIBLE_BASE_URL),
      supportsTools: true,
      supportsUsage: true,
    },
    {
      id: "ollama",
      label: "Ollama",
      configured: Boolean(env.OLLAMA_BASE_URL),
      supportsTools: false,
      supportsUsage: false,
    },
  ];
}

async function gigachatAccessToken(env: Env) {
  if (gigachatCache && gigachatCache.expiresAt > Date.now() + 60_000) return gigachatCache.token;
  const authKey = env.GIGACHAT_AUTH_KEY;
  if (!authKey) throw new Error("Не задан GIGACHAT_AUTH_KEY");
  const response = await fetch(env.GIGACHAT_AUTH_URL, {
    method: "POST",
    headers: {
      Authorization: authKey.startsWith("Basic ") ? authKey : `Basic ${authKey}`,
      RqUID: crypto.randomUUID(),
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: `scope=${encodeURIComponent(env.GIGACHAT_SCOPE)}`,
  });
  if (!response.ok) {
    throw new Error(`GigaChat не выдал токен: HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { access_token?: string; expires_at?: number };
  if (!payload.access_token) throw new Error("GigaChat не вернул access_token");
  const rawExpiry = payload.expires_at ?? Date.now() + 30 * 60 * 1000;
  const expiresAt = rawExpiry < 1_000_000_000_000 ? rawExpiry * 1000 : rawExpiry;
  gigachatCache = { token: payload.access_token, expiresAt };
  return payload.access_token;
}

function buildModel(id: ProviderId, env: Env): ChatModel {
  if (id === "yandex") {
    if (!env.YANDEX_API_KEY || !env.YANDEX_FOLDER_ID) throw new Error("YandexGPT не настроен: нужны YANDEX_API_KEY и YANDEX_FOLDER_ID");
    const provider = createOpenAICompatible({
      name: "yandex",
      baseURL: "https://llm.api.cloud.yandex.net/v1",
      apiKey: env.YANDEX_API_KEY,
      headers: {
        "x-folder-id": env.YANDEX_FOLDER_ID,
        Authorization: `Api-Key ${env.YANDEX_API_KEY}`,
      },
    });
    const modelId = `gpt://${env.YANDEX_FOLDER_ID}/${env.YANDEX_MODEL}`;
    return { providerId: id, modelId, model: provider.languageModel(modelId), supportsTools: true, supportsUsage: true };
  }

  if (id === "gigachat") {
    const provider = createOpenAICompatible({
      name: "gigachat",
      baseURL: env.GIGACHAT_BASE_URL,
      apiKey: () => gigachatAccessToken(env),
    });
    return {
      providerId: id,
      modelId: env.GIGACHAT_MODEL,
      model: provider.languageModel(env.GIGACHAT_MODEL),
      supportsTools: true,
      supportsUsage: true,
    };
  }

  if (id === "openai-compatible") {
    if (!env.OPENAI_COMPATIBLE_API_KEY || !env.OPENAI_COMPATIBLE_BASE_URL) {
      throw new Error("OpenAI-compatible не настроен: нужны OPENAI_COMPATIBLE_BASE_URL и OPENAI_COMPATIBLE_API_KEY");
    }
    const provider = createOpenAICompatible({
      name: "openai-compatible",
      baseURL: env.OPENAI_COMPATIBLE_BASE_URL,
      apiKey: env.OPENAI_COMPATIBLE_API_KEY,
    });
    return {
      providerId: id,
      modelId: env.OPENAI_COMPATIBLE_MODEL,
      model: provider.languageModel(env.OPENAI_COMPATIBLE_MODEL),
      supportsTools: true,
      supportsUsage: true,
    };
  }

  const provider = createOpenAICompatible({
    name: "ollama",
    baseURL: env.OLLAMA_BASE_URL,
    apiKey: "ollama",
  });
  return {
    providerId: id,
    modelId: env.OLLAMA_MODEL,
    model: provider.languageModel(env.OLLAMA_MODEL),
    supportsTools: false,
    supportsUsage: false,
  };
}

export function resolveChatModel(requested?: string | null): ChatModel {
  const env = getEnv();
  const info = listProviders(env);
  const explicit = requested && requested !== "auto" ? requested : env.LLM_PROVIDER;
  if (explicit === "demo") return demoModel();
  if (explicit !== "auto") {
    if (!providerIds.includes(explicit as ProviderId)) throw new Error("Неизвестный провайдер");
    const selected = info.find((item) => item.id === explicit);
    if (!selected?.configured) throw new Error("Этот провайдер не настроен. Выберите «Демо» или добавьте ключ на сервере.");
    return buildModel(selected.id, env);
  }
  const fallback = info.find((item) => item.id !== "ollama" && item.id !== "demo" && item.configured);
  if (!fallback) return demoModel();
  return buildModel(fallback.id, env);
}
