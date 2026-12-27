"use client";

import { useSyncExternalStore } from "react";
import {
  isClientReady,
  llmSettingsSchema,
  officialEndpointFromSettings,
  type LlmSettings,
  type ServerProviderId,
} from "./settings";

const storageKey = "da-llm-settings";
const eventName = "da-llm-settings";
let cachedRaw = "";
let cachedSettings: LlmSettings = {};

export function readLlmSettings(): LlmSettings {
  if (typeof window === "undefined") return cachedSettings;
  const raw = window.localStorage.getItem(storageKey) ?? "";
  if (raw === cachedRaw) return cachedSettings;
  cachedRaw = raw;
  if (!raw) {
    cachedSettings = {};
    return cachedSettings;
  }
  try {
    const parsed = llmSettingsSchema.safeParse(JSON.parse(raw));
    cachedSettings = parsed.success ? migrateSettings(parsed.data) : {};
  } catch {
    cachedSettings = {};
  }
  return cachedSettings;
}

function subscribe(onChange: () => void) {
  window.addEventListener(eventName, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(eventName, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const emptySettings: LlmSettings = {};

export function useLlmSettings() {
  return useSyncExternalStore(subscribe, readLlmSettings, () => emptySettings);
}

function migrateSettings(settings: LlmSettings): LlmSettings {
  if (!settings.openaiCompatible) return settings;
  return {
    ...settings,
    openaiCompatible: {
      endpoint: officialEndpointFromSettings(settings.openaiCompatible),
      apiKey: settings.openaiCompatible.apiKey,
      model: settings.openaiCompatible.model,
    },
  };
}

export function saveLlmSettings(settings: LlmSettings) {
  const parsed = llmSettingsSchema.parse(settings);
  const raw = JSON.stringify(parsed);
  cachedRaw = raw;
  cachedSettings = parsed;
  window.localStorage.setItem(storageKey, raw);
  window.dispatchEvent(new Event(eventName));
}

export function credentialsForRequest(providerId: string): LlmSettings | undefined {
  const settings = readLlmSettings();
  if (providerId === "auto") {
    const picked: LlmSettings = {};
    if (isClientReady(settings, "yandex") && settings.yandex) picked.yandex = settings.yandex;
    if (isClientReady(settings, "gigachat") && settings.gigachat) picked.gigachat = settings.gigachat;
    if (isClientReady(settings, "openai-compatible") && settings.openaiCompatible) {
      picked.openaiCompatible = {
        endpoint: settings.openaiCompatible.endpoint,
        apiKey: settings.openaiCompatible.apiKey,
        model: settings.openaiCompatible.model,
      };
    }
    return Object.keys(picked).length > 0 ? picked : undefined;
  }
  const id = providerId as ServerProviderId;
  if (!isClientReady(settings, id)) return undefined;
  if (id === "yandex" && settings.yandex) return { yandex: settings.yandex };
  if (id === "gigachat" && settings.gigachat) return { gigachat: settings.gigachat };
  if (id === "openai-compatible" && settings.openaiCompatible) {
    return {
      openaiCompatible: {
        endpoint: settings.openaiCompatible.endpoint,
        apiKey: settings.openaiCompatible.apiKey,
        model: settings.openaiCompatible.model,
      },
    };
  }
  return undefined;
}
