import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { ensureDatabase } from "@/server/db/bootstrap";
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
    delete process.env.FREE_RPM_LIMIT;
    delete process.env.FREE_RPD_LIMIT;
    resetEnvCache();
  });

  it("returns retry-after after the per-user minute budget is exhausted", async () => {
    await resetRateLimits();
    const subject = userRateSubject("rate-user-a");
    expect((await takeRateLimit(subject, "chat")).ok).toBe(true);
    expect((await takeRateLimit(subject, "chat")).ok).toBe(true);
    const blocked = await takeRateLimit(subject, "chat");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
      expect(blocked.message).not.toMatch(/rate-user|user:/i);
    }
    const other = await takeRateLimit(userRateSubject("rate-user-b"), "chat");
    expect(other.ok).toBe(true);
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
