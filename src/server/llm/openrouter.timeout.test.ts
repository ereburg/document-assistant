import { beforeAll, afterEach, describe, expect, it, vi } from "bun:test";
import { openRouterChatFetch, openRouterEmbeddings } from "./openrouter";

import { ensureDatabase } from "@/server/db/bootstrap";
import { freeEmbeddingModel } from "./profiles";
beforeAll(async () => {
  await ensureDatabase();
}, 30000);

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
    await expect(openRouterEmbeddings(["вопрос"], freeEmbeddingModel, "test-key")).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(6_000);
  });

  it("keeps the chat fallback chain inside the total budget", async () => {
    const fetchSpy = hangUntilAbort();
    const fetcher = await openRouterChatFetch(
      [
        "google/gemma-4-31b-it:free",
        "google/gemma-4-26b-a4b-it:free",
        "z-ai/glm-5.3:free",
        "openrouter/free",
      ],
      "test-key",
    );
    const started = Date.now();
    await expect(
      fetcher("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        body: JSON.stringify({ messages: [] }),
      }),
    ).rejects.toThrow();
    const elapsed = Date.now() - started;
    expect(fetchSpy.mock.calls.length).toBeGreaterThan(1);
    expect(elapsed).toBeGreaterThan(8_000);
    expect(elapsed).toBeLessThan(24_000);
  }, 30_000);

  it("switches models on 429 and 503 without replaying the successful body", async () => {
    const models: string[] = [];
    globalThis.fetch = (async (_: unknown, init: RequestInit) => {
      models.push(JSON.parse(String(init.body)).model);
      return new Response("ok", { status: [429, 503, 200][models.length - 1] });
    }) as typeof fetch;
    const fetcher = await openRouterChatFetch(
      ["google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free", "z-ai/glm-5.3:free"],
      "fake",
    );
    expect(
      await (
        await fetcher("https://openrouter.ai/api/v1/chat/completions", {
          body: JSON.stringify({ messages: [] }),
        })
      ).text(),
    ).toBe("ok");
    expect(models).toEqual([
      "google/gemma-4-31b-it:free",
      "google/gemma-4-26b-a4b-it:free",
      "z-ai/glm-5.3:free",
    ]);
  });
  for (const partial of [false, true])
    it(
      "bounds a stalled HTTP 200 stream, partial=" + partial,
      async () => {
        let cancelled = false;
        let requests = 0;
        globalThis.fetch = (async () => {
          requests++;
          return new Response(
            new ReadableStream({
              start(c) {
                if (partial) c.enqueue(new Uint8Array([65]));
              },
              cancel() {
                cancelled = true;
              },
            }),
          );
        }) as typeof fetch;
        const fetcher = await openRouterChatFetch(
          ["google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free"],
          "fake",
          50,
        );
        const reader = (
          await fetcher("https://openrouter.ai/api/v1/chat/completions", {
            body: JSON.stringify({ messages: [] }),
          })
        ).body!.getReader();
        if (partial) expect((await reader.read()).value?.[0]).toBe(65);
        await expect(reader.read()).rejects.toThrow();
        expect(cancelled).toBe(true);
        expect(requests).toBe(1);
      },
      1500,
    );

  it("cancels a stalled reader immediately on user abort", async () => {
    let cancelled = false;
    globalThis.fetch = (async () =>
      new Response(
        new ReadableStream({
          cancel() {
            cancelled = true;
          },
        }),
      )) as typeof fetch;
    const abort = new AbortController();
    const fetcher = await openRouterChatFetch(["google/gemma-4-31b-it:free"], "fake");
    const response = await fetcher("https://openrouter.ai/api/v1/chat/completions", {
      signal: abort.signal,
      body: JSON.stringify({ messages: [] }),
    });
    const pending = response.text();
    abort.abort();
    await expect(pending).rejects.toThrow();
    expect(cancelled).toBe(true);
  });
});
