import { describe, expect, it } from "vitest";
import { probeProvider } from "./probe";

describe("probeProvider", () => {
  it("ignores a visitor openai address and does not echo the key", async () => {
    const result = await probeProvider("openai-compatible", {
      openaiCompatible: { baseURL: "http://127.0.0.1:9/v1", apiKey: "super-secret-key", model: "m" },
    });
    expect(result.message).not.toContain("super-secret-key");
    expect(JSON.stringify(result)).not.toContain("super-secret-key");
  });

  it("does not probe Ollama from a visitor-supplied address", async () => {
    const previous = process.env.OLLAMA_BASE_URL;
    delete process.env.OLLAMA_BASE_URL;
    try {
      const result = await probeProvider("ollama", {
        ollama: { baseURL: "http://127.0.0.1:9/v1", model: "qwen" },
      });
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/OLLAMA_BASE_URL|самостоятельном/);
    } finally {
      if (previous === undefined) delete process.env.OLLAMA_BASE_URL;
      else process.env.OLLAMA_BASE_URL = previous;
    }
  });
});
