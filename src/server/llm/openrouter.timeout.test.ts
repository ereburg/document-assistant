import { afterEach, describe, expect, it, vi } from "bun:test";
import { openRouterChatFetch, openRouterEmbeddings } from "./openrouter";

const originalFetch = globalThis.fetch;

function hangUntilAbort() {
  const fetchSpy = vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) return;
        if (signal.aborted) {
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          return;
        }
        signal.addEventListener("abort", () => {
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      }),
  );
  globalThis.fetch = fetchSpy as typeof fetch;
  return fetchSpy;
}

describe("openrouter timeouts", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("falls back from embeddings within four seconds", async () => {
    hangUntilAbort();
    const started = Date.now();
    await expect(openRouterEmbeddings(["вопрос"], "embed-model", "test-key")).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(6_000);
  });

  it("keeps the chat fallback chain inside the total budget", async () => {
    const fetchSpy = hangUntilAbort();
    const fetcher = await openRouterChatFetch(["model-a", "model-b", "model-c", "model-d"], "test-key");
    const started = Date.now();
    await expect(fetcher("https://example.test/chat", { method: "POST", body: "{}" })).rejects.toThrow();
    const elapsed = Date.now() - started;
    expect(fetchSpy.mock.calls.length).toBeGreaterThan(1);
    expect(elapsed).toBeGreaterThan(8_000);
    expect(elapsed).toBeLessThan(24_000);
  }, 30_000);
});
