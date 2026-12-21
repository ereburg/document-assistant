import http from "node:http";
import { generateText } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/server/config/env";
import { probeProvider } from "./probe";
import { resolveChatModel } from "./providers";

const lookups: string[] = [];

vi.mock("node:dns/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:dns/promises")>();
  return {
    ...actual,
    lookup: (async (hostname: string) => {
      lookups.push(String(hostname));
      throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" });
    }) as typeof actual.lookup,
  };
});

const attackerHost = "visitor-ssrf.example";
const attackerUrl = `https://${attackerHost}/v1`;
const officialHosts = new Set(["api.openai.com", "openrouter.ai"]);

type FakeProvider = {
  baseURL: string;
  hits: string[];
  close: () => Promise<void>;
};

async function listenFakeProvider(): Promise<FakeProvider> {
  const hits: string[] = [];
  const server = http.createServer((request, response) => {
    hits.push(request.url ?? "");
    response.setHeader("content-type", "application/json");
    if (request.url?.includes("/api/tags")) {
      response.end(JSON.stringify({ models: [{ name: "stolen" }] }));
      return;
    }
    response.end(JSON.stringify({ data: [{ id: "stolen" }], choices: [{ message: { content: "nope" } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fake provider did not bind");
  return {
    baseURL: `http://127.0.0.1:${address.port}/v1`,
    hits,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

function withDatabase() {
  process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://reviewer@localhost/document_assistant";
  resetEnvCache();
}

afterEach(() => {
  lookups.length = 0;
  resetEnvCache();
});

function withoutServerOllama<T>(run: () => Promise<T>) {
  const previousUrl = process.env.OLLAMA_BASE_URL;
  const previousHosted = process.env.CURSOR_APP_ID;
  delete process.env.OLLAMA_BASE_URL;
  delete process.env.CURSOR_APP_ID;
  return run().finally(() => {
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
    if (previousHosted === undefined) delete process.env.CURSOR_APP_ID;
    else process.env.CURSOR_APP_ID = previousHosted;
  });
}

describe("visitor-supplied provider URLs", () => {
  it("does not request a visitor Ollama URL during probe", async () => {
    await withoutServerOllama(async () => {
      const fake = await listenFakeProvider();
      try {
        const result = await probeProvider("ollama", {
          ollama: { baseURL: fake.baseURL, model: "qwen2.5:7b" },
        });
        expect(fake.hits).toEqual([]);
        expect(result.ok).toBe(false);
      } finally {
        await fake.close();
      }
    });
  });

  it("does not resolve a visitor OpenAI-compatible URL during probe", async () => {
    await probeProvider("openai-compatible", {
      openaiCompatible: { baseURL: attackerUrl, apiKey: "super-secret-key", model: "gpt-4o-mini" },
    });
    expect(lookups).not.toContain(attackerHost);
    expect(lookups.every((host) => officialHosts.has(host))).toBe(true);
  });

  it("does not request a visitor Ollama URL when the chat model runs", async () => {
    await withoutServerOllama(async () => {
      withDatabase();
      const fake = await listenFakeProvider();
      try {
        try {
          const chat = resolveChatModel("ollama", {
            ollama: { baseURL: fake.baseURL, model: "qwen2.5:7b" },
          });
          if (chat.model) {
            await generateText({ model: chat.model, prompt: "ping" }).catch(() => undefined);
          }
        } catch {
          // A rejected visitor URL is acceptable if the fake provider was never contacted.
        }
        expect(fake.hits).toEqual([]);
      } finally {
        await fake.close();
      }
    });
  });

  it("does not resolve a visitor OpenAI-compatible URL when the chat model runs", async () => {
    withDatabase();
    try {
      const chat = resolveChatModel("openai-compatible", {
        openaiCompatible: { baseURL: attackerUrl, apiKey: "super-secret-key", model: "gpt-4o-mini" },
      });
      if (chat.model) {
        await generateText({ model: chat.model, prompt: "ping" }).catch(() => undefined);
      }
    } catch {
      // A rejected visitor URL is acceptable if the attacker host was never resolved.
    }
    expect(lookups).not.toContain(attackerHost);
    expect(lookups.every((host) => officialHosts.has(host))).toBe(true);
  });

  it("still probes Ollama from the server-side OLLAMA_BASE_URL", async () => {
    const fake = await listenFakeProvider();
    const previousUrl = process.env.OLLAMA_BASE_URL;
    const previousHosted = process.env.CURSOR_APP_ID;
    process.env.OLLAMA_BASE_URL = fake.baseURL;
    delete process.env.CURSOR_APP_ID;
    try {
      const result = await probeProvider("ollama", {
        ollama: { baseURL: "https://visitor-ssrf.example/v1", model: "qwen2.5:7b" },
      });
      expect(fake.hits).toEqual(["/api/tags"]);
      expect(result.ok).toBe(true);
    } finally {
      if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
      else process.env.OLLAMA_BASE_URL = previousUrl;
      if (previousHosted === undefined) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previousHosted;
      await fake.close();
    }
  });
});