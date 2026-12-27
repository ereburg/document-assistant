import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { ensureDatabase, resetDatabaseBootstrapForTests } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";
import { resetRateLimits, takeRateLimit, userRateSubject } from "./pg-rate-limit";

describe("postgres rate limit", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.FREE_RPM_LIMIT = "2";
    process.env.FREE_RPD_LIMIT = "10";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  afterAll(() => {
    resetDatabaseBootstrapForTests();
    delete process.env.FREE_RPM_LIMIT;
    delete process.env.FREE_RPD_LIMIT;
    resetEnvCache();
  });

  it("returns retry-after after the per-user minute budget is exhausted", async () => {
    await resetRateLimits();
    const now = new Date("2026-01-01T10:59:59.950Z");
    const subject = userRateSubject("rate-user-a");
    expect((await takeRateLimit(subject, "chat", now)).ok).toBe(true);
    expect((await takeRateLimit(subject, "chat", now)).ok).toBe(true);
    const blocked = await takeRateLimit(subject, "chat", now);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.retryAfterSeconds).toBe(1);
      expect(blocked.message).not.toMatch(/rate-user|user:/i);
    }
    const other = await takeRateLimit(userRateSubject("rate-user-b"), "chat");
    expect(other.ok).toBe(true);
  });

  it("allows another request at the start of the next minute", async () => {
    await resetRateLimits();
    const key = userRateSubject("window-boundary");
    const before = new Date("2026-01-01T10:59:59.999Z");
    for (const expected of [true, true, false])
      expect((await takeRateLimit(key, "chat", before)).ok).toBe(expected);
    expect((await takeRateLimit(key, "chat", new Date(before.getTime() + 1))).ok).toBe(true);
  });

  it("shares the minute budget across chat modes under a concurrent burst", async () => {
    const now = new Date("2026-01-03T10:00:15Z");
    const key = userRateSubject("burst");
    const results = await Promise.all(
      Array.from({ length: 24 }, (_, i) => takeRateLimit(key, i % 2 ? "chat" : "chat_byok", now)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(results.filter((r) => !r.ok && r.retryAfterSeconds === 45)).toHaveLength(22);
    expect((await takeRateLimit(key, "upload", now)).ok).toBe(true);
  });

  it("treats a non-positive limit as exhausted", async () => {
    process.env.FREE_RPM_LIMIT = "0";
    resetEnvCache();
    await resetRateLimits();
    const blocked = await takeRateLimit(userRateSubject("rate-user-zero"), "chat");
    expect(blocked.ok).toBe(false);
    process.env.FREE_RPM_LIMIT = "2";
    resetEnvCache();
  });
});
