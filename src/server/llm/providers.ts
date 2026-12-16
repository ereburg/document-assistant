import { createHash } from "node:crypto";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { resolveProviderChoice, type EnvProviderFlags, type LlmSettings } from "@/entities/llm-provider/model/settings";
import type { Env } from "@/server/config/env";
import { getEnv } from "@/server/config/env";
import { allowProviderLoopback, assertFetchableUrl, guardedFetch } from "./safe-url";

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
const gigachatTokens = new Map<string, TokenCache>();

export function envProviderFlags(env: Env = getEnv()): EnvProviderFlags {
  return {
    yandex: Boolean(env.YANDEX_API_KEY && env.YANDEX_FOLDER_ID),
    gigachat: Boolean(env.GIGACHAT_AUTH_KEY),
    openaiCompatible: Boolean(env.OPENAI_COMPATIBLE_API_KEY && env.OPENAI_COMPATIBLE_BASE_URL),
    ollama: Boolean(process.env.OLLAMA_BASE_URL?.trim()),
  };
}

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
      configured: envProviderFlags(env).ollama,
      supportsTools: false,
      supportsUsage: false,
    },
  ];
}

async function gigachatAccessToken(authKey: string, authUrl: string, scope: string) {
  const cacheKey = createHash("sha256").update(authKey).digest("hex");
  const cached = gigachatTokens.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const response = await fetch(authUrl, {
    method: "POST",
    headers: {
      Authorization: authKey.startsWith("Basic ") ? authKey : `Basic ${authKey}`,
      RqUID: crypto.randomUUID(),
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: `scope=${encodeURIComponent(scope)}`,
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("GigaChat не выдал токен");
  const payload = (await response.json()) as { access_token?: string; expires_at?: number };
  if (!payload.access_token) throw new Error("GigaChat не вернул токен");
  const rawExpiry = payload.expires_at ?? Date.now() + 30 * 60 * 1000;
  const expiresAt = rawExpiry < 1_000_000_000_000 ? rawExpiry * 1000 : rawExpiry;
  gigachatTokens.set(cacheKey, { token: payload.access_token, expiresAt });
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
    const authKey = env.GIGACHAT_AUTH_KEY;
    if (!authKey) throw new Error("GigaChat не настроен");
    const provider = createOpenAICompatible({
      name: "gigachat",
      baseURL: env.GIGACHAT_BASE_URL,
      apiKey: () => gigachatAccessToken(authKey, env.GIGACHAT_AUTH_URL, env.GIGACHAT_SCOPE),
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

function buildClientModel(id: ProviderId, settings: LlmSettings, env: Env): ChatModel {
  if (id === "yandex" && settings.yandex) {
    const { apiKey, folderId, model } = settings.yandex;
    const provider = createOpenAICompatible({
      name: "yandex",
      baseURL: "https://llm.api.cloud.yandex.net/v1",
      apiKey,
      headers: { "x-folder-id": folderId, Authorization: `Api-Key ${apiKey}` },
    });
    const modelId = `gpt://${folderId}/${model}`;
    return { providerId: id, modelId, model: provider.languageModel(modelId), supportsTools: true, supportsUsage: true };
  }
  if (id === "gigachat" && settings.gigachat) {
    const { authKey, model } = settings.gigachat;
    const provider = createOpenAICompatible({
      name: "gigachat",
      baseURL: env.GIGACHAT_BASE_URL,
      apiKey: () => gigachatAccessToken(authKey, env.GIGACHAT_AUTH_URL, env.GIGACHAT_SCOPE),
    });
    return { providerId: id, modelId: model, model: provider.languageModel(model), supportsTools: true, supportsUsage: true };
  }
  if (id === "openai-compatible" && settings.openaiCompatible) {
    const { baseURL, apiKey, model } = settings.openaiCompatible;
    assertFetchableUrl(baseURL, false);
    const provider = createOpenAICompatible({ name: "openai-compatible", baseURL, apiKey, fetch: guardedFetch(false) });
    return { providerId: id, modelId: model, model: provider.languageModel(model), supportsTools: true, supportsUsage: true };
  }
  if (id === "ollama" && settings.ollama) {
    const { baseURL, model } = settings.ollama;
    const loopback = allowProviderLoopback();
    assertFetchableUrl(baseURL, loopback);
    const provider = createOpenAICompatible({ name: "ollama", baseURL, apiKey: "ollama", fetch: guardedFetch(loopback) });
    return { providerId: id, modelId: model, model: provider.languageModel(model), supportsTools: false, supportsUsage: false };
  }
  throw new Error(id === "ollama" ? "Укажите адрес в настройках" : "Укажите ключ в настройках");
}

export function resolveChatModel(requested?: string | null, client?: LlmSettings | null): ChatModel {
  const env = getEnv();
  const ask = requested && requested.length > 0 ? requested : env.LLM_PROVIDER;
  const choice = resolveProviderChoice(ask, envProviderFlags(env), client);
  if (!choice.ok) throw new Error(choice.message);
  if (choice.id === "demo") return demoModel();
  if (choice.source === "client") return buildClientModel(choice.id, client ?? {}, env);
  return buildModel(choice.id, env);
}
