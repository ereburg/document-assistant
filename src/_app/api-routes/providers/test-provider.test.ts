import { afterEach, beforeAll, describe, expect, it } from "bun:test";
import { POST as demoLogin } from "../auth/demo-login";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { resetRateLimits } from "@/server/rate-limit/pg-rate-limit";

const { POST: postProbe } = await import("./test-provider");

function cookieHeader(responseHeaders: Headers) {
  return responseHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

describe("POST /api/providers/test", () => {
  let cookie = "";

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
    const login = await demoLogin(
      new Request("http://local/api/auth/demo", { method: "POST", headers: { "x-real-ip": "203.0.113.41" } }),
    );
    cookie = cookieHeader(login.headers);
  }, 60_000);

  afterEach(async () => {
    await resetRateLimits();
  });

  it("ignores a visitor Ollama URL posted to the probe route", async () => {
    const previousUrl = process.env.OLLAMA_BASE_URL;
    const previousHosted = process.env.CURSOR_APP_ID;
    delete process.env.OLLAMA_BASE_URL;
    delete process.env.CURSOR_APP_ID;
    try {
      const response = await postProbe(
        new Request("http://local/api/providers/test", {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify({
            provider: "ollama",
            extraConfig: { baseURL: "http://127.0.0.1:9/v1" },
          }),
        }),
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as { ok: boolean };
      expect(body.ok).toBe(false);
    } finally {
      if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
      else process.env.OLLAMA_BASE_URL = previousUrl;
      if (previousHosted === undefined) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previousHosted;
    }
  });

  it("rate-limits the probe route per user", async () => {
    const headers = { "content-type": "application/json", cookie };
    const body = JSON.stringify({ provider: "demo" });
    for (let index = 0; index < 8; index += 1) {
      const response = await postProbe(
        new Request("http://local/api/providers/test", { method: "POST", headers, body }),
      );
      expect(response.status).toBe(200);
    }
    const blocked = await postProbe(
      new Request("http://local/api/providers/test", { method: "POST", headers, body }),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
  });

  it("rejects BYOK probes for the demo account", async () => {
    const response = await postProbe(
      new Request("http://local/api/providers/test", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ provider: "openai", apiKey: "sk-demo-probe-key" }),
      }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "demo_readonly" } });
  });
});
