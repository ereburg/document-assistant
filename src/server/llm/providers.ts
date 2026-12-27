import { demoPolicy } from "@/server/config/demo-mode";
import "server-only";

import { createHash } from "node:crypto";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { DemoReadonlyError, readByokSecret, type ByokProviderId } from "@/server/byok/store";
import type { Env } from "@/server/config/env";
import { getEnv } from "@/server/config/env";
import {
  configuredOllamaBaseUrl,
  GIGACHAT_AUTH_URL,
  GIGACHAT_BASE_URL,
  OPENAI_BASE_URL,
  OPENROUTER_BASE_URL,
  YANDEX_BASE_URL,
} from "./provider-endpoints";
import { openRouterChatFetch } from "./openrouter";
import {
  isPlatformProfile,
  listPlatformProfiles,
  modelChainFor,
  parseByokProfile,
  platformConfigured,
  profileLabel,
  type ProfileInfo,
} from "./profiles";

export type ChatModel = {
  profileId: string;
  profileLabel: string;
  isFree: boolean;
  providerId: string;
  modelId: string;
  model: LanguageModel | null;
  supportsTools: boolean;
  supportsUsage: boolean;
};

type TokenCache = { token: string; expiresAt: number };
const gigachatTokens = new Map<string, TokenCache>();

function demoModel(): ChatModel {
  return {
    profileId: "demo",
    profileLabel: "Демо",
    isFree: true,
    providerId: "demo",
    modelId: "demo",
    model: null,
    supportsTools: true,
    supportsUsage: true,
  };
}

function localQwen() {
  const env = getEnv();
  if (
    process.env.CONTEXT_LOCAL_QWEN !== "1" ||
    process.env.CURSOR_APP_ID ||
    process.env.VERCEL ||
    !["http://127.0.0.1:8000/v1", "http://127.0.0.1:39117/v1"].includes(env.OPENAI_COMPATIBLE_BASE_URL ?? "")
  )
    return null;
  return {
    id: "local-qwen",
    label: "Qwen · локально",
    configured: true,
    isFree: true,
    supportsTools: false,
    supportsUsage: true,
  };
}
export async function listChatProfiles(userId: string, isDemo = false): Promise<ProfileInfo[]> {
  const profiles = listPlatformProfiles();
  const { listByokSettings } = await import("@/server/byok/store");
  const byok = isDemo || !demoPolicy().personalKeys ? [] : await listByokSettings(userId);
  const extras: ProfileInfo[] = byok
    .filter((item) => item.isConfigured)
    .map((item) => ({
      id: `byok:${item.providerId}`,
      label: item.defaultModel ? `Свой ключ · ${item.providerId}` : `Свой ключ · ${item.providerId}`,
      configured: true,
      isFree: item.providerId === "openrouter",
      supportsTools: true,
      supportsUsage: true,
    }));
  const qwen = localQwen();
  if (qwen) extras.push(qwen);
  const ollama = Boolean(configuredOllamaBaseUrl());
  return [
    ...profiles,
    ...extras,
    {
      id: "demo",
      label: "Демо",
      configured: true,
      isFree: true,
      supportsTools: true,
      supportsUsage: true,
    },
    {
      id: "ollama",
      label: "Ollama",
      configured: ollama,
      isFree: true,
      supportsTools: false,
      supportsUsage: false,
      hint: ollama ? undefined : "Ollama доступна при локальном или самостоятельном запуске",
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
  if (!response.ok) throw new Error("token_unavailable");
  const payload = (await response.json()) as { access_token?: string; expires_at?: number };
  if (!payload.access_token) throw new Error("token_unavailable");
  const rawExpiry = payload.expires_at ?? Date.now() + 30 * 60 * 1000;
  const expiresAt = rawExpiry < 1_000_000_000_000 ? rawExpiry * 1000 : rawExpiry;
  gigachatTokens.set(cacheKey, { token: payload.access_token, expiresAt });
  return payload.access_token;
}

function ollamaModel(env: Env): ChatModel {
  const baseURL = configuredOllamaBaseUrl();
  if (!baseURL) throw new Error("ollama_unavailable");
  const provider = createOpenAICompatible({
    name: "ollama",
    baseURL,
    apiKey: "ollama",
  });
  return {
    profileId: "ollama",
    profileLabel: "Ollama",
    isFree: true,
    providerId: "ollama",
    modelId: env.OLLAMA_MODEL,
    model: provider.languageModel(env.OLLAMA_MODEL),
    supportsTools: false,
    supportsUsage: false,
  };
}

async function platformModel(
  profileId: "assistant-default" | "assistant-fast" | "assistant-deep",
): Promise<ChatModel> {
  const chain = modelChainFor(profileId);
  const primary = chain[0];
  if (!primary) throw new Error("platform_unconfigured");
  const provider = createOpenAICompatible({
    name: "platform",
    baseURL: OPENROUTER_BASE_URL,
    apiKey: getEnv().OPENROUTER_API_KEY,
    fetch: await openRouterChatFetch(chain),
  });
  return {
    profileId,
    profileLabel: profileLabel(profileId),
    isFree: true,
    providerId: profileId,
    modelId: profileId,
    model: provider.languageModel(primary),
    supportsTools: true,
    supportsUsage: true,
  };
}

async function byokModel(userId: string, providerId: ByokProviderId, isDemo: boolean): Promise<ChatModel> {
  if (isDemo || !demoPolicy().personalKeys) throw new DemoReadonlyError();
  const stored = await readByokSecret(userId, providerId, isDemo);
  if (!stored) throw new Error("invalid_key");
  const modelId = stored.defaultModel || defaultModelFor(providerId);
  if (providerId === "yandex") {
    const folderId = stored.extraConfig.folderId;
    if (!folderId) throw new Error("invalid_key");
    const provider = createOpenAICompatible({
      name: "yandex",
      baseURL: YANDEX_BASE_URL,
      apiKey: stored.apiKey,
      headers: { "x-folder-id": folderId, Authorization: `Api-Key ${stored.apiKey}` },
    });
    const yandexModel = `gpt://${folderId}/${modelId}`;
    return byokChat(`byok:${providerId}`, provider.languageModel(yandexModel));
  }
  if (providerId === "gigachat") {
    const env = getEnv();
    const token = await gigachatAccessToken(stored.apiKey, GIGACHAT_AUTH_URL, env.GIGACHAT_SCOPE);
    const provider = createOpenAICompatible({
      name: "gigachat",
      baseURL: GIGACHAT_BASE_URL,
      apiKey: token,
    });
    return byokChat(`byok:${providerId}`, provider.languageModel(modelId));
  }
  const baseURL = providerId === "openai" ? OPENAI_BASE_URL : OPENROUTER_BASE_URL;
  const provider = createOpenAICompatible({
    name: "byok",
    baseURL,
    apiKey: stored.apiKey,
    ...(providerId === "openrouter" ? { fetch: await openRouterChatFetch([modelId], stored.apiKey) } : {}),
  });
  return byokChat(`byok:${providerId}`, provider.languageModel(modelId));
}

function defaultModelFor(providerId: ByokProviderId) {
  if (providerId === "yandex") return "yandexgpt/latest";
  if (providerId === "gigachat") return "GigaChat";
  if (providerId === "openai") return "gpt-4o-mini";
  return "openrouter/free";
}

function byokChat(profileId: string, model: LanguageModel): ChatModel {
  return {
    profileId,
    profileLabel: "Свой ключ",
    isFree: profileId === "byok:openrouter",
    providerId: profileId,
    modelId: profileId,
    model,
    supportsTools: true,
    supportsUsage: true,
  };
}

export async function resolveChatModel(
  requested: string | null | undefined,
  userId: string,
  isDemo = false,
): Promise<ChatModel> {
  const env = getEnv();
  const ask =
    requested && requested.length > 0 ? requested : platformConfigured() ? "assistant-default" : "demo";
  if (ask === "demo" || ask === "auto") {
    if (ask === "auto" && platformConfigured()) return platformModel("assistant-default");
    if (ask === "demo" || !platformConfigured()) return demoModel();
  }
  if (isPlatformProfile(ask)) {
    if (!platformConfigured()) return demoModel();
    return platformModel(ask);
  }
  const byok = parseByokProfile(ask);
  if (byok) return byokModel(userId, byok as ByokProviderId, isDemo);
  if (ask === "local-qwen" && localQwen()) {
    const provider = createOpenAICompatible({
      name: "local-qwen",
      baseURL: env.OPENAI_COMPATIBLE_BASE_URL!,
      apiKey: "local",
      fetch: (url, init) =>
        fetch(url, {
          ...init,
          redirect: "error",
          signal: AbortSignal.any([AbortSignal.timeout(90000), ...(init?.signal ? [init.signal] : [])]),
        }),
    });
    return {
      profileId: ask,
      profileLabel: "Qwen · локально",
      providerId: ask,
      modelId: env.OPENAI_COMPATIBLE_MODEL,
      isFree: true,
      model: provider.languageModel(env.OPENAI_COMPATIBLE_MODEL),
      supportsTools: true,
      supportsUsage: true,
    };
  }
  if (ask === "ollama") return ollamaModel(env);
  throw new Error("unknown_profile");
}

export function listProviders() {
  return listPlatformProfiles();
}
