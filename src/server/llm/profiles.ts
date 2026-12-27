import "server-only";

import { getEnv } from "@/server/config/env";

export const platformProfileIds = ["assistant-default", "assistant-fast", "assistant-deep"] as const;
export type PlatformProfileId = (typeof platformProfileIds)[number];

export type ProfileInfo = {
  id: string;
  label: string;
  configured: boolean;
  isFree: boolean;
  supportsTools: boolean;
  supportsUsage: boolean;
  hint?: string;
};

const labels: Record<PlatformProfileId, string> = {
  "assistant-default": "Умный (Free)",
  "assistant-fast": "Быстрый (Free)",
  "assistant-deep": "Большой контекст (Free)",
};

const defaultChains: Record<PlatformProfileId, string[]> = {
  "assistant-default": ["nvidia/nemotron-3.5-lightning:free", "openrouter/free"],
  "assistant-fast": [
    "google/gemma-4-26b-a4b-it:free",
    "nvidia/nemotron-3.5-lightning:free",
    "openrouter/free",
  ],
  "assistant-deep": ["z-ai/glm-5.3:free", "google/gemma-4-31b-it:free", "openrouter/free"],
};

const freeChatModels = new Set(Object.values(defaultChains).flat());
export function isFreeChatModel(model: string) {
  return freeChatModels.has(model);
}

export const freeEmbeddingModel = "nvidia/nemotron-3.5-embed-8b:free";

function splitModels(value: string | undefined) {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function platformConfigured() {
  return Boolean(getEnv().OPENROUTER_API_KEY?.trim());
}

export function modelChainFor(profileId: PlatformProfileId) {
  const env = getEnv();
  if (profileId === "assistant-default") {
    const primary = env.OPENROUTER_PRIMARY_MODEL?.trim();
    const fallback = splitModels(env.OPENROUTER_FALLBACK_MODELS);
    if (primary) return [primary, ...fallback.filter((model) => model !== primary)];
  }
  return defaultChains[profileId];
}

export function embeddingModelId() {
  return getEnv().OPENROUTER_EMBEDDING_MODEL?.trim() || freeEmbeddingModel;
}

export function isPlatformProfile(value: string): value is PlatformProfileId {
  return (platformProfileIds as readonly string[]).includes(value);
}

export function parseByokProfile(value: string) {
  if (!value.startsWith("byok:")) return null;
  const providerId = value.slice("byok:".length).trim();
  return providerId || null;
}

export function listPlatformProfiles(): ProfileInfo[] {
  const configured = platformConfigured();
  return platformProfileIds.map((id) => ({
    id,
    label: labels[id],
    configured,
    isFree: true,
    supportsTools: true,
    supportsUsage: true,
    hint: configured ? undefined : "Бесплатный профиль включится, когда на сервере задан ключ платформы.",
  }));
}

export function profileLabel(profileId: string) {
  if (isPlatformProfile(profileId)) return labels[profileId];
  if (profileId === "demo") return "Демо";
  if (profileId === "ollama") return "Ollama";
  if (profileId.startsWith("byok:")) return "Свой ключ";
  return "Профиль";
}
