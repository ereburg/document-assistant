import { toUIMessageStream } from "ai";
import { beforeAll, describe, expect, it } from "bun:test";
import { POST as postChat } from "./post-chat";
import { POST as demoLogin } from "../auth/demo-login";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { containsUpstreamLeak, sanitizeUpstreamError } from "@/server/llm/sanitize-error";

function cookieHeader(responseHeaders: Headers) {
  return responseHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

describe("chat zero upstream leakage", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("does not accept browser credentials and keeps provider internals out of the error", async () => {
    const login = await demoLogin(
      new Request("http://local/api/auth/demo", { method: "POST", headers: { "x-real-ip": "203.0.113.90" } }),
    );
    const cookie = cookieHeader(login.headers);
    const response = await postChat(
      new Request("http://local/api/chat", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          id: "leak-chat",
          messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "телефон регистратуры" }] }],
          credentials: {
            openaiCompatible: {
              apiKey: "sk-or-leaked",
              model: "google/gemma",
              baseURL: "https://openrouter.ai/api/v1",
            },
          },
        }),
      }),
    );
    const text = await response.text();
    expect(response.status).toBe(400);
    expect(containsUpstreamLeak(text)).toBe(false);
    expect(text).not.toContain("sk-or-leaked");
  });

  it("sanitizes stream error parts before they reach the client", async () => {
    const upstream = Object.assign(
      new Error("OpenRouter 503 https://openrouter.ai/api/v1 google/gemma sk-or-secret"),
      { status: 503 },
    );
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue({ type: "error", error: upstream });
        controller.close();
      },
    });
    const ui = toUIMessageStream({
      stream: stream as never,
      onError: (error) => sanitizeUpstreamError(error).message,
    });
    const reader = ui.getReader();
    let text = "";
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      text += JSON.stringify(next.value);
    }
    expect(containsUpstreamLeak(text)).toBe(false);
    expect(text).not.toMatch(/openrouter|sk-or-|gemma|https:\/\//i);
    expect(text).toMatch(/недоступна|request_failed|provider_unavailable|Модель/i);
  });
});
