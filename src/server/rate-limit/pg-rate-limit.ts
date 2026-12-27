import "server-only";

import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { rowsOf } from "@/server/db/rows";
import { getEnv } from "@/server/config/env";

export type RateLimitBucket =
  | "auth_demo"
  | "auth_signup"
  | "chat"
  | "chat_byok"
  | "upload"
  | "providers_test"
  | "document_retry"
  | "settings_write";

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number; message: string };

function hashSubject(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function userRateSubject(userId: string) {
  return hashSubject(`user:${userId}`);
}

export function addressRateSubject(headers: { get(name: string): string | null }) {
  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1);
  const address = forwarded || headers.get("x-real-ip")?.trim() || "unknown";
  return hashSubject(`ip:${address}`);
}

function windowStart(kind: "minute" | "day", now: Date) {
  if (kind === "minute") {
    return new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  }
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(now);
  return new Date(`${day}T00:00:00+03:00`);
}

function retryAfter(kind: "minute" | "day", start: Date, now: Date) {
  const end = kind === "minute" ? start.getTime() + 60_000 : start.getTime() + 24 * 60 * 60 * 1000;
  return Math.max(1, Math.ceil((end - now.getTime()) / 1000));
}

let lastCleanupAt = 0;

async function cleanupExpired(now: Date) {
  if (now.getTime() - lastCleanupAt < 60_000) return;
  lastCleanupAt = now.getTime();
  const cutoff = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  await getDb().execute(sql`delete from rate_limit_counters where window_start < ${cutoff}::timestamptz`);
}

async function increment(
  subjectKey: string,
  bucket: RateLimitBucket | "openrouter",
  windowKind: "minute" | "day",
  start: Date,
  limit: number,
) {
  if (limit <= 0) return false;
  const result = await getDb().execute(sql`
    insert into rate_limit_counters (subject_key, bucket, window_kind, window_start, count)
    values (${subjectKey}, ${bucket}, ${windowKind}, ${start.toISOString()}::timestamptz, 1)
    on conflict (subject_key, bucket, window_kind, window_start)
    do update set count = rate_limit_counters.count + 1
    where rate_limit_counters.count < ${limit}
    returning count
  `);
  return rowsOf(result).length > 0;
}

// During demo seeding the database is already migrated, but ensureDatabase is
// still pending. Awaiting it here would deadlock startup with remote embeddings.
export async function reserveOpenRouterRequest(apiKey: string, now = new Date()) {
  const subject = hashSubject("openrouter:" + apiKey);
  const { OPENROUTER_RPM_LIMIT: rpm, OPENROUTER_RPD_LIMIT: rpd } = getEnv();
  if (!rpm || !rpd) return false;
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  return (
    (await increment(subject, "openrouter", "minute", windowStart("minute", now), rpm)) &&
    (await increment(subject, "openrouter", "day", day, rpd))
  );
}

// Only expose availability, never a shared key, its fingerprint or exact usage.
export async function platformAvailability(now = new Date()) {
  const env = getEnv();
  const key = env.OPENROUTER_API_KEY?.trim();
  if (!key) return "unconfigured";
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  const minute = windowStart("minute", now);
  const result = await getDb().execute(sql`
 select window_kind,count from rate_limit_counters
 where subject_key=${hashSubject("openrouter:" + key)} and bucket='openrouter'
 and ((window_kind='minute' and window_start=${minute.toISOString()}::timestamptz)
 or (window_kind='day' and window_start=${day.toISOString()}::timestamptz))`);
  const count = (kind: string) => Number(rowsOf(result).find((r) => r.window_kind === kind)?.count ?? 0);
  if (count("day") >= env.OPENROUTER_RPD_LIMIT) return "daily_limit";
  if (count("minute") >= env.OPENROUTER_RPM_LIMIT) return "minute_limit";
  return "available";
}

function limitsFor(bucket: RateLimitBucket) {
  const env = getEnv();
  if (bucket === "chat" || bucket === "chat_byok")
    return { minute: env.FREE_RPM_LIMIT, day: env.FREE_RPD_LIMIT };
  if (bucket === "upload") return { minute: env.FREE_RPM_LIMIT, day: env.UPLOAD_RPD_LIMIT };
  if (bucket === "providers_test") return { minute: env.FREE_RPM_LIMIT, day: env.PROBE_RPD_LIMIT };
  if (bucket === "document_retry" || bucket === "settings_write")
    return { minute: env.FREE_RPM_LIMIT, day: env.FREE_RPD_LIMIT };
  if (bucket === "auth_signup") return { minute: env.DEMO_RPM_LIMIT, day: env.FREE_RPD_LIMIT };
  return { minute: env.DEMO_RPM_LIMIT, day: env.FREE_RPD_LIMIT };
}

function messageFor(bucket: RateLimitBucket) {
  if (bucket === "upload") return "Слишком много загрузок. Попробуйте позже.";
  if (bucket === "providers_test") return "Слишком много проверок подключения. Попробуйте позже.";
  if (bucket === "auth_demo") return "Слишком много попыток демо-входа. Попробуйте позже.";
  if (bucket === "auth_signup") return "Слишком много регистраций. Попробуйте позже.";
  if (bucket === "document_retry") return "Слишком много повторных индексаций. Попробуйте позже.";
  if (bucket === "settings_write") return "Слишком много сохранений ключей. Попробуйте позже.";
  return "Слишком много вопросов. Попробуйте позже.";
}

export async function takeActorRateLimit(
  headers: { get(name: string): string | null },
  userId: string,
  bucket: RateLimitBucket,
): Promise<RateLimitResult> {
  const byAddress = await takeRateLimit(addressRateSubject(headers), bucket);
  if (!byAddress.ok) return byAddress;
  return takeRateLimit(userRateSubject(userId), bucket);
}

export async function resetRateLimits() {
  await ensureDatabase();
  await getDb().execute(sql`delete from rate_limit_counters`);
}

export async function takeRateLimit(
  subjectKey: string,
  bucket: RateLimitBucket,
  now = new Date(),
): Promise<RateLimitResult> {
  await ensureDatabase();
  await cleanupExpired(now);
  const limits = limitsFor(bucket);
  const minuteStart = windowStart("minute", now);
  const dayStart = windowStart("day", now);
  const minuteOk = await increment(
    subjectKey,
    bucket === "chat_byok" ? "chat" : bucket,
    "minute",
    minuteStart,
    limits.minute,
  );
  if (!minuteOk) {
    return {
      ok: false,
      retryAfterSeconds: retryAfter("minute", minuteStart, now),
      message: messageFor(bucket),
    };
  }
  if (bucket === "chat_byok") return { ok: true };
  const dayOk = await increment(subjectKey, bucket, "day", dayStart, limits.day);
  if (!dayOk) {
    return { ok: false, retryAfterSeconds: retryAfter("day", dayStart, now), message: messageFor(bucket) };
  }
  return { ok: true };
}
