import { describe, expect, it, spyOn } from "bun:test";
import * as transport from "./safe-url";
import { probeProvider } from "./probe";

describe("probeProvider", () => {
  it("does not echo the key", async () => {
    const key = "super-secret-key";
    const request = spyOn(transport, "guardedFetch").mockReturnValue(
      (async () => new Response("Invalid token: " + key, { status: 401 })) as typeof fetch,
    );
    try {
      const result = await probeProvider("openai", { apiKey: key, defaultModel: "gpt-4o-mini" });
      expect(request).toHaveBeenCalledWith(false);
      expect(result).toMatchObject({ ok: false, message: "Ключ не принят" });
      expect(JSON.stringify(result)).not.toContain(key);
    } finally {
      request.mockRestore();
    }
  });

  it("does not probe Ollama from a visitor-supplied address", async () => {
    const previous = process.env.OLLAMA_BASE_URL;
    delete process.env.OLLAMA_BASE_URL;
    try {
      const result = await probeProvider("ollama", {
        extraConfig: { baseURL: "http://127.0.0.1:9/v1" },
      });
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/OLLAMA_BASE_URL|самостоятельном/);
    } finally {
      if (previous === undefined) delete process.env.OLLAMA_BASE_URL;
      else process.env.OLLAMA_BASE_URL = previous;
    }
  });
});
