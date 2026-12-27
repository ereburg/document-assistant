import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "bun:test";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { DEMO_USER_ID } from "@/server/db/constants";
import { account, user, documents } from "@/server/db/schema";
import { resetEnvCache } from "@/server/config/env";
import {
  cleanupExpiredDemoUsers,
  createTemporaryDemoUser,
  ensureDemoUser,
  isDemoAccountEmail,
  isReservedDemoEmail,
  temporaryDemoEmail,
} from "./demo-user";

describe("ensureDemoUser", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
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

  it("treats every address on the reserved demo domain as a demo account", () => {
    const email = temporaryDemoEmail("demo-11111111-1111-4111-8111-111111111111");
    expect(email).toBe("demo-11111111-1111-4111-8111-111111111111@demo.document-assistant.local");
    expect(isReservedDemoEmail("Visitor@Demo.Document-Assistant.Local")).toBe(true);
    expect(isDemoAccountEmail("visitor@demo.document-assistant.local")).toBe(true);
    expect(isDemoAccountEmail("visitor@example.com")).toBe(false);
  });

  it("derives a stable fallback password across restarts without DEMO_USER_PASSWORD", async () => {
    delete process.env.DEMO_USER_PASSWORD;
    const { demoUserPassword } = await import("./demo-user");
    const first = await demoUserPassword();
    const second = await demoUserPassword();
    expect(first).toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(32);
  });

  it("keeps the expired owner and file for a retry, even after concurrent cleanup", async () => {
    const { id } = await createTemporaryDemoUser();
    const db = getDb();
    const file = crypto.randomUUID();
    await db
      .update(user)
      .set({ createdAt: new Date(0) })
      .where(eq(user.id, id));
    await db.insert(documents).values({
      id: file,
      userId: id,
      title: "retry",
      status: "ready",
      mime: "application/pdf",
      sizeBytes: 12,
    });
    const now = new Date("2000-01-01");
    expect(
      await cleanupExpiredDemoUsers(now, async () => {
        throw Error("disk busy");
      }),
    ).toBe(0);
    expect(await db.select().from(documents).where(eq(documents.id, file))).toHaveLength(1);
    const remove = async (key: string) => {
      expect(key).toBe(file);
    };
    const counts = await Promise.all([
      cleanupExpiredDemoUsers(now, remove),
      cleanupExpiredDemoUsers(now, remove),
    ]);
    expect(counts[0] + counts[1]).toBe(1);
    expect(await db.select().from(documents).where(eq(documents.id, file))).toHaveLength(0);
    expect(await db.select().from(user).where(eq(user.id, DEMO_USER_ID))).toHaveLength(1);
  });
});
