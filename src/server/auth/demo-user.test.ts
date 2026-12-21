import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { DEMO_USER_ID } from "@/server/db/constants";
import { account, user } from "@/server/db/schema";
import { resetEnvCache } from "@/server/config/env";
import { ensureDemoUser } from "./demo-user";

describe("ensureDemoUser", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "vitest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  afterEach(async () => {
    delete process.env.DEMO_USER_EMAIL;
    delete process.env.DEMO_USER_PASSWORD;
    await ensureDemoUser();
  });

  it("updates the seeded demo row when DEMO_USER_EMAIL is customized", async () => {
    process.env.DEMO_USER_EMAIL = "custom-demo@example.com";
    const demo = await ensureDemoUser();
    expect(demo.id).toBe(DEMO_USER_ID);
    expect(demo.email).toBe("custom-demo@example.com");
    const [row] = await getDb().select().from(user).where(eq(user.id, DEMO_USER_ID));
    expect(row?.email).toBe("custom-demo@example.com");
  });

  it("does not rehash the demo password on every call without DEMO_USER_PASSWORD", async () => {
    delete process.env.DEMO_USER_PASSWORD;
    await ensureDemoUser();
    const [first] = await getDb()
      .select({ password: account.password })
      .from(account)
      .where(eq(account.userId, DEMO_USER_ID));
    await ensureDemoUser();
    const [second] = await getDb()
      .select({ password: account.password })
      .from(account)
      .where(eq(account.userId, DEMO_USER_ID));
    expect(first?.password).toBeTruthy();
    expect(second?.password).toBe(first?.password);
  });

  it("derives a stable fallback password across restarts without DEMO_USER_PASSWORD", async () => {
    delete process.env.DEMO_USER_PASSWORD;
    const { demoUserPassword } = await import("./demo-user");
    const first = await demoUserPassword();
    const second = await demoUserPassword();
    expect(first).toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(32);
  });
});
