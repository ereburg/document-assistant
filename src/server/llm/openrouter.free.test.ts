import { afterEach, beforeAll, expect, it, vi } from "bun:test";
import { resetEnvCache } from "@/server/config/env";
import { ensureDatabase } from "@/server/db/bootstrap";
import { reserveOpenRouterRequest, resetRateLimits } from "@/server/rate-limit/pg-rate-limit";
import { openRouterChatFetch, openRouterEmbeddings } from "./openrouter";
import { freeEmbeddingModel } from "./profiles";
import { probeProvider } from "./probe";
import { ratesFor } from "./pricing";

const endpoint = "https://openrouter.ai/api/v1/chat/completions";
const body = JSON.stringify({ messages: [{ role: "user", content: "test" }] });
const original = globalThis.fetch;
beforeAll(async () => {
  await ensureDatabase();
}, 30000);
afterEach(() => {
  globalThis.fetch = original;
  delete process.env.OPENROUTER_RPM_LIMIT;
  delete process.env.OPENROUTER_RPD_LIMIT;
  resetEnvCache();
});

it("blocks paid primary, fallback, unknown free-looking IDs, embeddings and unsafe input before dispatch", async () => {
  const spy = vi.fn(async () => new Response("{}"));
  globalThis.fetch = spy as typeof fetch;
  for (const models of [
    ["openai/gpt-4o-mini"],
    ["openrouter/free", "openai/gpt-4o-mini"],
    ["fake/vendor:free"],
    ["openrouter/free:online"],
    [],
  ]) {
    await expect(openRouterChatFetch(models, "fake")).rejects.toThrow();
  }
  await expect(openRouterEmbeddings(["a"], "paid/embed", "fake")).rejects.toThrow();
  const send = await openRouterChatFetch(["openrouter/free"], "fake");
  await expect(send("https://example.test", { body })).rejects.toThrow();
  for (const invalid of ["{", "{}", JSON.stringify({ messages: [], tools: [{ type: "web_search" }] })])
    await expect(send(endpoint, { body: invalid })).rejects.toThrow();
  expect((await probeProvider("openrouter", { apiKey: "fake", defaultModel: "paid/chat" })).ok).toBe(false);
  expect(spy).not.toHaveBeenCalled();
});

it("pins the model, price ceiling, destination and disallows paid extras", async () => {
  const spy = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response("{}"));
  globalThis.fetch = spy as typeof fetch;
  const send = await openRouterChatFetch(["openrouter/free"], "personal");
  await send(endpoint, {
    body: JSON.stringify({
      messages: [],
      model: "paid/chat",
      models: ["paid/chat"],
      plugins: [{ id: "web" }],
      provider: { max_price: { prompt: 5 } },
    }),
  });
  const init = spy.mock.calls[0]?.[1];
  expect(init?.redirect).toBe("error");
  expect(JSON.parse(String(init?.body))).toEqual({
    model: "openrouter/free",
    messages: [],
    provider: { max_price: { prompt: 0, completion: 0, request: 0, image: 0 } },
  });
  expect(ratesFor("chat", "byok:openrouter")).toEqual({ inputPer1k: 0, outputPer1k: 0 });
});

it("charges attempts across retries and embeddings without using a different key's quota", async () => {
  await resetRateLimits();
  process.env.OPENROUTER_RPD_LIMIT = "1";
  resetEnvCache();
  const spy = vi.fn(async () => new Response(null, { status: 503 }));
  globalThis.fetch = spy as typeof fetch;
  const send = await openRouterChatFetch(["google/gemma-4-31b-it:free", "openrouter/free"], "shared");
  await expect(send(endpoint, { body })).rejects.toMatchObject({ status: 429 });
  await expect(openRouterEmbeddings(["a"], freeEmbeddingModel, "shared")).rejects.toMatchObject({
    status: 429,
  });
  expect(spy).toHaveBeenCalledTimes(1);
  expect(await reserveOpenRouterRequest("other")).toBe(true);
});

it("bounds concurrent attempts and resets the daily budget at UTC midnight", async () => {
  await resetRateLimits();
  process.env.OPENROUTER_RPD_LIMIT = "2";
  resetEnvCache();
  const now = new Date("2026-12-26T23:58:00Z");
  const attempts = await Promise.all(Array.from({ length: 6 }, () => reserveOpenRouterRequest("burst", now)));
  expect(attempts.filter(Boolean)).toHaveLength(2);
  expect(await reserveOpenRouterRequest("burst", new Date("2026-12-26T23:59:00Z"))).toBe(false);
  expect(await reserveOpenRouterRequest("burst", new Date("2026-12-27T00:00:00Z"))).toBe(true);
  process.env.OPENROUTER_RPD_LIMIT = "0";
  resetEnvCache();
  expect(await reserveOpenRouterRequest("other")).toBe(false);
});
