import { beforeAll, expect, it } from "bun:test";
import { getAuth } from "./auth";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";

const origin = "https://context.example";
const providers = ["github", "google"] as const;
beforeAll(async () => {
  delete process.env.DATABASE_URL;
  Object.assign(process.env, {
    DA_PGLITE_DIR: "memory://",
    EMBEDDING_PROVIDER: "local",
    BETTER_AUTH_SECRET: "test-only-acceptance-secret-of-32-characters",
    BETTER_AUTH_URL: origin,
    GITHUB_CLIENT_ID: "test-github",
    GITHUB_CLIENT_SECRET: "fixture-github",
    GOOGLE_CLIENT_ID: "test-google",
    GOOGLE_CLIENT_SECRET: "fixture-google",
  });
  resetEnvCache();
  await ensureDatabase();
  const context = await (await getAuth()).$context;
  for (const id of providers) {
    const adapter = context.socialProviders.find((item) => item.id === id)!;
    // Only replace the two calls that cross the provider boundary.
    adapter.validateAuthorizationCode = async ({ code, redirectURI }) => {
      if (code !== "approved" || redirectURI !== origin + "/api/auth/callback/" + id)
        throw Error("unexpected callback");
      return { accessToken: "fixture-token" };
    };
    adapter.getUserInfo = async () => ({
      user: { name: "Test owner", email: "owner@example.org", emailVerified: true },
      data: { id: id + "-id", sub: id + "-id" },
    });
  }
}, 60000);

function client() {
  const cookies = new Map<string, string>();
  return async (path: string, body?: object) => {
    const response = await (
      await getAuth()
    ).handler(
      new Request(origin + "/api/auth/" + path, {
        method: body ? "POST" : "GET",
        headers: { origin, "content-type": "application/json", cookie: [...cookies.values()].join("; ") },
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
    for (const item of response.headers.getSetCookie()) {
      const pair = item.split(";")[0];
      const name = pair.split("=")[0];
      if (pair === name + "=") cookies.delete(name);
      else cookies.set(name, pair);
    }
    return response;
  };
}

it("handles cancellation, linked logins and logout for both OAuth adapters", async () => {
  let owner: string | undefined;
  for (const provider of providers) {
    const request = client();
    const start = async () => {
      const response = await request("sign-in/social", {
        provider,
        callbackURL: origin + "/chat",
        errorCallbackURL: origin + "/login",
        disableRedirect: true,
      });
      expect(response.status).toBe(200);
      const target = new URL((await response.json()).url);
      expect(target.searchParams.get("redirect_uri")).toBe(origin + "/api/auth/callback/" + provider);
      const state = target.searchParams.get("state");
      expect(state).toBeTruthy();
      return "callback/" + provider + "?state=" + encodeURIComponent(state!);
    };
    const cancel = await request((await start()) + "&error=access_denied");
    expect(cancel.headers.get("location")).toContain(origin + "/login?error=access_denied");
    expect(await (await request("get-session")).json()).toBeNull();
    const success = await request((await start()) + "&code=approved");
    expect(success.headers.get("location")).toBe(origin + "/chat");
    const session = await (await request("get-session")).json();
    expect(session.user.email).toBe("owner@example.org");
    owner ??= session.user.id;
    expect(session.user.id).toBe(owner);
    expect((await request("sign-out", {})).ok).toBe(true);
    expect(await (await request("get-session")).json()).toBeNull();
  }
}, 20000);
