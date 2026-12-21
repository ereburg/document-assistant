import { beforeAll, describe, expect, it } from "vitest";
import { POST as postChat } from "./post-chat";
import { POST as demoLogin } from "../auth/demo-login";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { containsUpstreamLeak } from "@/server/llm/sanitize-error";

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
    process.env.BETTER_AUTH_SECRET = "vitest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("does not accept browser credentials and keeps provider internals out of the error", async () => {
    const login = await demoLogin(new Request("http://local/api/auth/demo", { method: "POST", headers: { "x-real-ip": "203.0.113.90" } }));
    const cookie = cookieHeader(login.headers);
    const response = await postChat(
      new Request("http://local/api/chat", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          id: "leak-chat",
          messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "телефон регистратуры" }] }],
          credentials: { openaiCompatible: { apiKey: "sk-or-leaked", model: "google/gemma", baseURL: "https://openrouter.ai/api/v1" } },
        }),
      }),
    );
    const text = await response.text();
    expect(response.status).toBe(400);
    expect(containsUpstreamLeak(text)).toBe(false);
    expect(text).not.toContain("sk-or-leaked");
  });
});
