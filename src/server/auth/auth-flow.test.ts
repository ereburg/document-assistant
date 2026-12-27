import { beforeAll, describe, expect, it } from "bun:test";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { getAuth } from "./auth";
import { demoUserPassword, ensureDemoUser } from "./demo-user";

describe("email auth flow", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = process.env.DA_PGLITE_DIR || "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("registers and signs in with email and password", async () => {
    const auth = await getAuth();
    const email = `flow-${crypto.randomUUID()}@example.com`;
    const signedUp = await auth.api.signUpEmail({
      body: { email, password: "password1", name: "Flow User" },
    });
    expect(signedUp.user.email).toBe(email);

    const signedIn = await auth.api.signInEmail({
      returnHeaders: true,
      body: { email, password: "password1" },
    });
    expect(signedIn.response.user.email).toBe(email);
    expect(signedIn.headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it("creates the demo user idempotently", async () => {
    const first = await ensureDemoUser();
    const second = await ensureDemoUser();
    expect(second.id).toBe(first.id);
    expect(second.email).toBe(first.email);
  });

  it("rejects public email sign-in for the demo account", async () => {
    await ensureDemoUser();
    const auth = await getAuth();
    await expect(
      auth.api.signInEmail({
        body: { email: "demo@document-assistant.local", password: await demoUserPassword() },
      }),
    ).rejects.toThrow();
  });
});
