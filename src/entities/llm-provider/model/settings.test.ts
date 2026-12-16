import { describe, expect, it } from "vitest";
import { llmSettingsSchema, resolveProviderChoice, type EnvProviderFlags, type LlmSettings } from "./settings";

const emptyEnv: EnvProviderFlags = {
  yandex: false,
  gigachat: false,
  openaiCompatible: false,
  ollama: false,
};

const yandexClient: LlmSettings = {
  yandex: { apiKey: "key", folderId: "folder", model: "yandexgpt/latest" },
};

describe("resolveProviderChoice", () => {
  it("falls back to demo when nothing is configured", () => {
    expect(resolveProviderChoice("auto", emptyEnv, null)).toEqual({ ok: true, id: "demo", source: "demo" });
  });

  it("uses env when the client did not override it", () => {
    expect(resolveProviderChoice("auto", { ...emptyEnv, yandex: true }, null)).toEqual({ ok: true, id: "yandex", source: "env" });
    expect(resolveProviderChoice("yandex", { ...emptyEnv, yandex: true }, null)).toEqual({ ok: true, id: "yandex", source: "env" });
  });

  it("prefers a complete browser setup over env", () => {
    expect(resolveProviderChoice("auto", { ...emptyEnv, yandex: true }, { openaiCompatible: { baseURL: "https://openrouter.ai/api/v1", apiKey: "sk", model: "openai/gpt-4o-mini" } })).toEqual({
      ok: true,
      id: "openai-compatible",
      source: "client",
    });
    expect(resolveProviderChoice("yandex", { ...emptyEnv, yandex: true }, yandexClient)).toEqual({ ok: true, id: "yandex", source: "client" });
  });

  it("does not treat the default Ollama address as configured", () => {
    expect(resolveProviderChoice("ollama", emptyEnv, null)).toEqual({ ok: false, message: "Укажите адрес в настройках" });
  });

  it("uses Ollama from the browser when the address is saved there", () => {
    const client: LlmSettings = { ollama: { baseURL: "http://localhost:11434/v1", model: "qwen2.5:7b" } };
    expect(resolveProviderChoice("ollama", emptyEnv, client)).toEqual({ ok: true, id: "ollama", source: "client" });
  });

  it("accepts a browser ollama address and rejects a non-http url", () => {
    expect(llmSettingsSchema.safeParse({ ollama: { baseURL: "http://localhost:11434/v1", model: "qwen2.5:7b" } }).success).toBe(true);
    expect(llmSettingsSchema.safeParse({ ollama: { baseURL: "file:///tmp/model", model: "qwen" } }).success).toBe(false);
  });
});
