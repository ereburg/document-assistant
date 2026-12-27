import { beforeAll, describe, expect, it } from "bun:test";
import { POST as probe } from "../providers/test-provider";
import { DELETE, GET, PUT } from "./providers";
import { POST as demoLogin } from "../auth/demo-login";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { userProviderSettings } from "@/server/db/schema";
import { generateText } from "ai";
import { listChatProfiles, resolveChatModel } from "@/server/llm/providers";
import { saveByokSettings } from "@/server/byok/store";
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

  it("rejects paid OpenRouter models, including legacy records, and routes the personal key for free", async () => {
    const cookie = await signUp(`free-${crypto.randomUUID()}@example.com`);
    const save = (defaultModel?: string) =>
      PUT(
        new Request("http://local/api/settings/providers", {
          method: "PUT",
          headers: { cookie, "content-type": "application/json" },
          body: JSON.stringify({ providerId: "openrouter", apiKey: "personal-fixture", defaultModel }),
        }),
      );
    const unsafeProbe = await probe(
      new Request("http://local/api/providers/test", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ provider: "openrouter", apiKey: "do-not-forward" }),
      }),
    );
    expect(unsafeProbe.status).toBe(400);
    expect(await unsafeProbe.text()).not.toContain("do-not-forward");
    expect((await save("openai/gpt-4o-mini")).status).toBe(400);
    expect((await save()).status).toBe(200);
    const auth = await getAuth();
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    if (!session) throw new Error("Missing session");
    const id = session.user.id;
    const chat = await resolveChatModel("byok:openrouter", id);
    expect(chat.isFree).toBe(true);
    if (!chat.model) throw new Error("Missing model");
    const original = globalThis.fetch;
    let called = false;
    try {
      globalThis.fetch = (async (url, init) => {
        called = true;
        expect(String(url)).toBe("https://openrouter.ai/api/v1/chat/completions");
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer personal-fixture");
        expect(JSON.parse(String(init?.body))).toMatchObject({
          model: "openrouter/free",
          provider: { max_price: { prompt: 0, completion: 0, request: 0 } },
        });
        return Response.json({
          choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
        });
      }) as typeof fetch;
      expect((await generateText({ model: chat.model, prompt: "ping", maxRetries: 0 })).text).toBe("OK");
      expect(called).toBe(true);
      await saveByokSettings({
        userId: id,
        providerId: "openrouter",
        apiKey: "personal-fixture",
        defaultModel: "paid/chat",
      });
      await expect(resolveChatModel("byok:openrouter", id)).rejects.toThrow();
    } finally {
      globalThis.fetch = original;
    }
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

  it("keeps a previously saved key inaccessible until the operator allows it again", async () => {
    const email = "restricted-" + crypto.randomUUID() + "@example.com";
    const cookie = await signUp(email);
    const auth = await getAuth();
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    const userId = session!.user.id;
    const url = "http://local/api/settings/providers";
    const data = { providerId: "openrouter", apiKey: "fixture-only" };
    const req = (method: string) =>
      new Request(url, {
        method,
        headers: { cookie, "content-type": "application/json" },
        body: method === "PUT" ? JSON.stringify(data) : undefined,
      });
    expect((await PUT(req("PUT"))).status).toBe(200);
    const previous = { ...process.env };
    try {
      Object.assign(process.env, {
        DEMO_MODE: "true",
        DEMO_ALLOW_EMAIL_LOGIN: "true",
        DEMO_ALLOW_REGISTRATION: "false",
        DEMO_ALLOW_PERSONAL_KEYS: "false",
        DEMO_ALLOW_OAUTH: "false",
      });
      expect((await GET(req("GET"))).status).toBe(403);
      expect((await PUT(req("PUT"))).status).toBe(403);
      expect((await DELETE(req("DELETE"))).status).toBe(403);
      expect((await listChatProfiles(userId)).some((p) => p.id.startsWith("byok:"))).toBe(false);
      await expect(resolveChatModel("byok:openrouter", userId, false)).rejects.toThrow("demo_readonly");
      process.env.DEMO_ALLOW_EMAIL_LOGIN = "false";
      expect((await GET(req("GET"))).status).toBe(401);
      process.env.DEMO_ALLOW_EMAIL_LOGIN = "true";
      process.env.DEMO_ALLOW_PERSONAL_KEYS = "true";
      expect((await listChatProfiles(userId)).some((p) => p.id === "byok:openrouter")).toBe(true);
    } finally {
      for (const name of [
        "DEMO_MODE",
        "DEMO_ALLOW_EMAIL_LOGIN",
        "DEMO_ALLOW_REGISTRATION",
        "DEMO_ALLOW_PERSONAL_KEYS",
        "DEMO_ALLOW_OAUTH",
      ]) {
        if (previous[name] === undefined) delete process.env[name];
        else process.env[name] = previous[name];
      }
    }
  });
});
