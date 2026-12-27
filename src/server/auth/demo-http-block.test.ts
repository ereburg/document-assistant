import { beforeAll, describe, expect, it } from "bun:test";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { getAuth } from "./auth";
import { demoUserPassword, ensureDemoUser } from "./demo-user";

describe("public demo credential sign-in", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
    await ensureDemoUser();
  }, 60_000);

  it("rejects /sign-in/email for the demo account even with the real password", async () => {
    const response = await (
      await getAuth()
    ).handler(
      new Request("http://local/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "demo@document-assistant.local",
          password: await demoUserPassword(),
        }),
      }),
    );
    expect(response.ok).toBe(false);
    expect(response.status).toBeGreaterThanOrEqual(400);
  });

  it("rejects email sign-up on the reserved demo domain", async () => {
    const response = await (
      await getAuth()
    ).handler(
      new Request("http://local/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Visitor",
          email: "visitor@demo.document-assistant.local",
          password: "password1",
        }),
      }),
    );
    expect(response.ok).toBe(false);
    expect(response.status).toBeGreaterThanOrEqual(400);
  });
});
