import { beforeAll, describe, expect, it, vi } from "bun:test";

vi.mock("@/server/rag/retrieve", async () => {
  const actual = await vi.importActual<typeof import("@/server/rag/retrieve")>("@/server/rag/retrieve");
  return {
    ...actual,
    retrieveForChat: async (...args: Parameters<typeof actual.retrieveForChat>) => {
      await new Promise((resolve) => setTimeout(resolve, 1_200));
      return actual.retrieveForChat(...args);
    },
  };
});

import { POST as postChat } from "./post-chat";
import { POST as demoLogin } from "../auth/demo-login";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";

function cookieHeader(responseHeaders: Headers) {
  return responseHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

describe("chat stream start", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("returns the SSE response before document retrieval finishes", async () => {
    const login = await demoLogin(
      new Request("http://local/api/auth/demo", { method: "POST", headers: { "x-real-ip": "203.0.113.55" } }),
    );
    const cookie = cookieHeader(login.headers);
    const started = Date.now();
    const response = await postChat(
      new Request("http://local/api/chat", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          id: "stream-start",
          messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "телефон регистратуры" }] }],
          profileId: "demo",
        }),
      }),
    );
    expect(Date.now() - started).toBeLessThan(800);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type") ?? "").toMatch(/text\/event-stream|application\/json/);
    await response.text();
  });
});
