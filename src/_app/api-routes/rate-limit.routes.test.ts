import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as demoLogin } from "./auth/demo-login";
import { POST as postChat } from "./chat/post-chat";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { resetRateLimits } from "@/server/rate-limit/pg-rate-limit";

function cookieHeader(responseHeaders: Headers) {
  return responseHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

describe("route rate limits", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "vitest-better-auth-secret-32chars";
    process.env.DEMO_RPM_LIMIT = "2";
    process.env.FREE_RPM_LIMIT = "1";
    process.env.FREE_RPD_LIMIT = "10";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  afterAll(() => {
    delete process.env.DEMO_RPM_LIMIT;
    delete process.env.FREE_RPM_LIMIT;
    delete process.env.FREE_RPD_LIMIT;
    resetEnvCache();
  });

  it("returns 429 and Retry-After for demo login and chat", async () => {
    await resetRateLimits();
    const headers = { "x-real-ip": "203.0.113.77" };
    expect((await demoLogin(new Request("http://local/api/auth/demo", { method: "POST", headers }))).status).toBe(200);
    expect((await demoLogin(new Request("http://local/api/auth/demo", { method: "POST", headers }))).status).toBe(200);
    const blockedDemo = await demoLogin(new Request("http://local/api/auth/demo", { method: "POST", headers }));
    expect(blockedDemo.status).toBe(429);
    expect(blockedDemo.headers.get("Retry-After")).toBeTruthy();

    const login = await demoLogin(new Request("http://local/api/auth/demo", { method: "POST", headers: { "x-real-ip": "203.0.113.78" } }));
    const cookie = cookieHeader(login.headers);
    const chatBody = {
      id: "rate-chat",
      messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "телефон регистратуры" }] }],
      profileId: "demo",
    };
    const first = await postChat(
      new Request("http://local/api/chat", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(chatBody) }),
    );
    expect(first.status).toBe(200);
    const second = await postChat(
      new Request("http://local/api/chat", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ ...chatBody, id: "rate-chat-2" }) }),
    );
    expect(second.status).toBe(429);
    expect(second.headers.get("Retry-After")).toBeTruthy();
    const payload = await second.text();
    expect(payload).not.toMatch(/203\.0\.113|demo@|userId/i);
  });
});
