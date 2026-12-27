import { beforeAll, describe, expect, it } from "bun:test";
import { DELETE, GET, PUT } from "./providers";
import { POST as demoLogin } from "../auth/demo-login";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { userProviderSettings } from "@/server/db/schema";
import { getAuth } from "@/server/auth/auth";

function cookieHeader(responseHeaders: Headers) {
  return responseHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function signUp(email: string) {
  const auth = await getAuth();
  const { headers } = await auth.api.signUpEmail({
    returnHeaders: true,
    body: { email, password: "password1", name: "Byok User" },
  });
  return cookieHeader(headers);
}

describe("encrypted BYOK settings", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.ENCRYPTION_KEY = "c".repeat(32);
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("stores a masked hint and never returns the plaintext key", async () => {
    const cookie = await signUp(`byok-${crypto.randomUUID()}@example.com`);
    const saved = await PUT(
      new Request("http://local/api/settings/providers", {
        method: "PUT",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          providerId: "openai",
          apiKey: "sk-live-plain-secret",
          defaultModel: "gpt-4o-mini",
        }),
      }),
    );
    expect(saved.status).toBe(200);
    const savedBody = await saved.json();
    expect(JSON.stringify(savedBody)).not.toContain("sk-live-plain-secret");
    expect(savedBody).toMatchObject({ providerId: "openai", isConfigured: true, keyHint: "•••cret" });

    const listed = await GET(new Request("http://local/api/settings/providers", { headers: { cookie } }));
    const body = await listed.json();
    expect(JSON.stringify(body)).not.toContain("sk-live-plain-secret");
    expect(JSON.stringify(body)).not.toMatch(/encryptedApiKey|authTag|"iv"/);

    const rows = await getDb().select().from(userProviderSettings);
    expect(rows.some((row) => row.encryptedApiKey.includes("sk-live-plain-secret"))).toBe(false);
  });

  it("blocks BYOK writes for the demo account and hides stored keys", async () => {
    const login = await demoLogin(
      new Request("http://local/api/auth/demo", { method: "POST", headers: { "x-real-ip": "203.0.113.91" } }),
    );
    const cookie = cookieHeader(login.headers);
    const saved = await PUT(
      new Request("http://local/api/settings/providers", {
        method: "PUT",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          providerId: "openai",
          apiKey: "sk-demo-should-fail",
          defaultModel: "gpt-4o-mini",
        }),
      }),
    );
    expect(saved.status).toBe(403);
    expect(await saved.json()).toMatchObject({ error: { code: "demo_readonly" } });

    const listed = await GET(new Request("http://local/api/settings/providers", { headers: { cookie } }));
    const body = (await listed.json()) as {
      providers: Array<{ isConfigured: boolean; keyHint: string | null }>;
    };
    expect(body.providers.every((row) => !row.isConfigured && row.keyHint === null)).toBe(true);

    const removed = await DELETE(
      new Request("http://local/api/settings/providers?providerId=openai", {
        method: "DELETE",
        headers: { cookie },
      }),
    );
    expect(removed.status).toBe(403);
  });
});
