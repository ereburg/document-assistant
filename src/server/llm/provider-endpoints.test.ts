import { afterEach, describe, expect, it } from "bun:test";
import { configuredOllamaBaseUrl, officialOpenAiCompatibleBaseUrl } from "./provider-endpoints";

afterEach(() => {
  delete process.env.CURSOR_APP_ID;
  delete process.env.ALLOW_HOSTED_OLLAMA;
  delete process.env.OLLAMA_BASE_URL;
});

describe("officialOpenAiCompatibleBaseUrl", () => {
  it("maps a known official host and ignores any other visitor URL", () => {
    expect(officialOpenAiCompatibleBaseUrl({ endpoint: "openai" })).toBe("https://api.openai.com/v1");
    expect(officialOpenAiCompatibleBaseUrl({ baseURL: "https://openrouter.ai/api/v1" })).toBe(
      "https://openrouter.ai/api/v1",
    );
    expect(officialOpenAiCompatibleBaseUrl({ baseURL: "https://visitor-ssrf.example/v1" })).toBe(
      "https://openrouter.ai/api/v1",
    );
  });
});

describe("configuredOllamaBaseUrl", () => {
  it("stays off on the hosted app unless explicitly allowed", () => {
    process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434/v1";
    process.env.CURSOR_APP_ID = "hosted";
    expect(configuredOllamaBaseUrl()).toBeNull();
    process.env.ALLOW_HOSTED_OLLAMA = "true";
    expect(configuredOllamaBaseUrl()).toBe("http://127.0.0.1:11434/v1");
  });
});
