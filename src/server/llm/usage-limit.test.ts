import { describe, expect, it } from "bun:test";
import { retrieve } from "@/server/rag/retrieve";
import { takeRateLimit } from "@/server/rate-limit/pg-rate-limit";

import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { resetEnvCache } from "@/server/config/env";
import { DEMO_USER_ID } from "@/server/db/constants";
import { usageLogs } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import {
  DailyLimitError,
  globalDailyLimitRub,
  recordUsage,
  spendToday,
  assertWithinDailyLimit,
  reserveEmbedding,
  settleEmbedding,
} from "./usage";
describe("globalDailyLimitRub", () => {
  it("caps the whole hosted demo above one browser session", () => {
    expect(globalDailyLimitRub(50)).toBe(500);
  });
});

it("isolates BYOK spend, idempotent retries and concurrent platform reservations", async () => {
  delete process.env.DATABASE_URL;
  Object.assign(process.env, {
    DA_PGLITE_DIR: "memory://",
    EMBEDDING_PROVIDER: "local",
    DAILY_LIMIT_RUB: "1",
    FREE_RPD_LIMIT: "1",
    FREE_RPM_LIMIT: "3",
    BETTER_AUTH_SECRET: "buntest-better-auth-secret-32chars",
    BETTER_AUTH_URL: "http://local",
  });
  resetEnvCache();
  await ensureDatabase();
  const id = crypto.randomUUID();
  expect((await takeRateLimit(id, "chat_byok")).ok).toBe(true);
  expect((await takeRateLimit(id, "chat")).ok).toBe(true);
  expect((await takeRateLimit(id, "chat")).ok).toBe(false);
  expect((await takeRateLimit(id, "chat_byok")).ok).toBe(false);
  const entry = {
    userId: DEMO_USER_ID,
    kind: "chat" as const,
    provider: "byok:openai",
    model: "personal",
    inputTokens: 100000,
    outputTokens: 0,
    latencyMs: 1,
    requestId: "req",
  };
  const before = await spendToday();
  await recordUsage(entry, id);
  await recordUsage(entry, id);
  expect(await getDb().select().from(usageLogs).where(eq(usageLogs.id, id))).toHaveLength(1);
  expect(await spendToday()).toBe(before);
  await assertWithinDailyLimit(DEMO_USER_ID);
  const results = await Promise.allSettled(
    [1, 2].map(() => reserveEmbedding(DEMO_USER_ID, "paid", 80000, "req")),
  );
  expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  for (const result of results)
    if (result.status === "rejected") expect(result.reason).toBeInstanceOf(DailyLimitError);
  for (const r of results)
    if (r.status === "fulfilled") {
      await settleEmbedding(r.value, 1000, 1);
      await settleEmbedding(r.value, 1000, 1);
    }
  expect(await spendToday()).toBeCloseTo(before + 0.01);
  const unreported = await reserveEmbedding(DEMO_USER_ID, "paid", 10000, "unknown");
  expect(await spendToday()).toBeCloseTo(before + 0.11);
  await settleEmbedding(unreported, 0, 20);
  expect(await spendToday()).toBeCloseTo(before + 0.01);
  // Exhaust the last part of the platform allowance. Even a direct search
  // without a request ID must fall back locally, before consulting the embedder.
  await reserveEmbedding(DEMO_USER_ID, "paid", 99000, "last");
  Object.assign(process.env, {
    EMBEDDING_PROVIDER: "openai-compatible",
    EMBEDDING_BASE_URL: "https://example.invalid",
    EMBEDDING_API_KEY: "fixture",
  });
  resetEnvCache();
  const result = await retrieve("До которого часа открыта запись?", DEMO_USER_ID);
  expect(result.mode).toBe("fts-fallback");
  expect(result.sources.length).toBeGreaterThan(0);
  expect(await spendToday()).toBeCloseTo(1);
}, 60000);
