import { afterEach, describe, expect, it, vi } from "bun:test";
import { byokOpenRouterFetch, openRouterChatFetch } from "./openrouter";

const originalFetch = globalThis.fetch;

function captureFetch() {
  const fetchSpy = vi.fn(
    async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } }),
  );
  globalThis.fetch = fetchSpy as typeof fetch;
  return fetchSpy;
}

function outgoingHeaders(fetchSpy: ReturnType<typeof vi.fn>) {
  const init = fetchSpy.mock.calls[0]?.[1] as RequestInit | undefined;
  return new Headers(init?.headers);
}

describe("openrouter request headers", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("sends one bearer token and one content type from the platform chat fetch", async () => {
    const fetchSpy = captureFetch();
    const fetcher = await openRouterChatFetch(["model-a"], "platform-key");
    await fetcher("https://example.test/chat", {
      method: "POST",
      headers: {
        authorization: "Bearer stale-key",
        "content-type": "application/json",
      },
      body: "{}",
    });
    const headers = outgoingHeaders(fetchSpy);
    expect(headers.get("authorization")).toBe("Bearer platform-key");
    expect(headers.get("authorization")).not.toContain(",");
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("sends one bearer token and one content type from the BYOK fetch", async () => {
    const fetchSpy = captureFetch();
    const fetcher = byokOpenRouterFetch("byok-key");
    await fetcher("https://example.test/chat", {
      method: "POST",
      headers: {
        Authorization: "Bearer stale-key",
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    const headers = outgoingHeaders(fetchSpy);
    expect(headers.get("authorization")).toBe("Bearer byok-key");
    expect(headers.get("authorization")).not.toContain(",");
    expect(headers.get("content-type")).toBe("application/json");
  });
});
