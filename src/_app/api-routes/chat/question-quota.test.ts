import { beforeAll, afterAll, expect, it } from "bun:test";
import { ensureDatabase, resetDatabaseBootstrapForTests } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { POST as login } from "../auth/demo-login";
import { GET as providers } from "../providers/list-providers";
import { POST as chat } from "./post-chat";

const secret = "fixture-not-a-credential-" + crypto.randomUUID();
const original = globalThis.fetch;
beforeAll(async () => {
  Object.assign(process.env, {
    EMBEDDING_PROVIDER: "local",
    BETTER_AUTH_URL: "http://local",
    BETTER_AUTH_SECRET: "buntest-better-auth-secret-32chars",
    OPENROUTER_API_KEY: secret,
    FREE_RPM_LIMIT: "40",
    OPENROUTER_RPM_LIMIT: "20",
  });
  resetEnvCache();
  await ensureDatabase();
}, 30000);
afterAll(() => {
  globalThis.fetch = original;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_RPM_LIMIT;
  delete process.env.FREE_RPM_LIMIT;
  resetEnvCache();
  resetDatabaseBootstrapForTests();
});

async function session() {
  const response = await login(new Request("http://local/api/auth/demo", { method: "POST" }));
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((s) => s.split(";")[0])
    .join("; ");
}
async function status(cookie: string) {
  const response = await providers(new Request("http://local/api/providers", { headers: { cookie } }));
  expect(response.headers.get("cache-control")).toContain("no-store");
  const text = await response.text();
  expect(text).not.toContain(secret);
  return JSON.parse(text).quota;
}
async function ask(cookie: string, profileId = "auto", signal?: AbortSignal) {
  const response = await chat(
    new Request("http://local/api/chat", {
      signal,
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        profileId,
        messages: [{ role: "user", parts: [{ type: "text", text: "Где получить результаты анализов?" }] }],
      }),
    }),
  );
  const text = await response.text();
  expect(text).not.toContain(secret);
  return { response, text };
}
function ok() {
  const data = [
    { delta: { role: "assistant", content: "Кабинет 214." }, finish_reason: null },
    { delta: {}, finish_reason: "stop" },
  ]
    .map((choice) => "data: " + JSON.stringify({ choices: [{ ...choice, index: 0 }] }) + "\n\n")
    .join("");
  return new Response(data + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
}

it("charges for answers once, isolates accounts, keeps demo available and reports shared capacity separately", async () => {
  const a = await session(),
    b = await session();
  let attempts = 0;
  globalThis.fetch = (async (url, init) => {
    expect(String(url)).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + secret);
    attempts++;
    if (attempts === 1) return new Response(secret, { status: 401 });
    if (attempts === 2) return new Response(null, { status: 429 });
    return ok();
  }) as typeof fetch;
  expect(await status(a)).toMatchObject({ limit: 5, remaining: 5, platform: "available" });
  const rejected = await ask(a);
  expect(rejected.text).toContain('"type":"error"');
  expect(await status(a)).toMatchObject({ used: 0, pending: 0 });
  for (let n = 1; n <= 5; n++) {
    const answer = await ask(a, n === 2 ? "assistant-fast" : "auto");
    expect(answer.text).toContain("214");
    expect(await status(a)).toMatchObject({ used: n, remaining: 5 - n, pending: 0 });
  }
  expect(attempts).toBe(7);
  const sixth = await ask(a, "assistant-deep");
  expect(sixth.response.status).toBe(429);
  expect(sixth.response.headers.get("retry-after")).toBeTruthy();
  expect(JSON.parse(sixth.text).error.code).toBe("question_limit");
  expect((await ask(a, "demo")).response.status).toBe(200);
  expect(attempts).toBe(7);
  expect((await status(b)).remaining).toBe(5);
  process.env.OPENROUTER_RPD_LIMIT = "7";
  resetEnvCache();
  expect((await status(b)).platform).toBe("daily_limit");
  expect(JSON.parse((await ask(b)).text).error.code).toBe("platform_daily_limit");
  expect((await status(b)).remaining).toBe(5);
  delete process.env.OPENROUTER_RPD_LIMIT;
  resetEnvCache();
}, 30000);

it("releases the hold after a cancelled stream", async () => {
  const cookie = await session();
  const abort = new AbortController();
  globalThis.fetch = (async () => {
    const response = ok();
    queueMicrotask(() => abort.abort());
    return response;
  }) as typeof fetch;
  await ask(cookie, "auto", abort.signal);
  expect(await status(cookie)).toMatchObject({ pending: 0, remaining: 5, used: 0 });
}, 10000);
