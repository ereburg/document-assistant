import { demoPolicy } from "@/server/config/demo-mode";
import "server-only";

export const YANDEX_BASE_URL = "https://llm.api.cloud.yandex.net/v1";
export const GIGACHAT_AUTH_URL = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";
export const GIGACHAT_BASE_URL = "https://api.giga.chat/v1";
export const OPENAI_BASE_URL = "https://api.openai.com/v1";
export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

export const openaiCompatibleEndpoints = {
  openai: OPENAI_BASE_URL,
  openrouter: OPENROUTER_BASE_URL,
} as const;

export type OpenAiCompatibleEndpoint = keyof typeof openaiCompatibleEndpoints;

export function officialOpenAiCompatibleBaseUrl(settings?: { endpoint?: string; baseURL?: string } | null) {
  if (settings?.endpoint === "openai" || settings?.endpoint === "openrouter") {
    return openaiCompatibleEndpoints[settings.endpoint];
  }
  const hint = settings?.baseURL;
  if (hint) {
    try {
      const host = new URL(hint).hostname.toLowerCase();
      if (host === "api.openai.com") return OPENAI_BASE_URL;
      if (host === "openrouter.ai") return OPENROUTER_BASE_URL;
    } catch {
      // Visitor URLs are never fetched; unknown hosts fall back to the official default.
    }
  }
  return OPENROUTER_BASE_URL;
}

export function hostedPublicMode() {
  return Boolean(process.env.CURSOR_APP_ID?.trim());
}

export function configuredOllamaBaseUrl() {
  if (demoPolicy().active) return null;
  if (hostedPublicMode() && process.env.ALLOW_HOSTED_OLLAMA !== "true") return null;
  const value = process.env.OLLAMA_BASE_URL?.trim();
  return value || null;
}

export function ollamaTagsUrl(baseURL: string) {
  const url = new URL(baseURL);
  url.pathname = "/api/tags";
  url.search = "";
  url.hash = "";
  return url.toString();
}
