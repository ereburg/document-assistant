import "server-only";

import { eq, sql } from "drizzle-orm";
import type { UsageBreakdown, UsageDay, UsageSummary } from "@/entities/usage/model/types";
import { getDb } from "@/server/db/client";
import { rowsOf } from "@/server/db/rows";
import { usageLogs } from "@/server/db/schema";
import { logger } from "@/server/observability/logger";
import { getEnv } from "@/server/config/env";
import { costRub, type UsageKind } from "./pricing";

export type { UsageKind };

export class DailyLimitError extends Error {
  readonly spent: number;
  readonly limit: number;

  constructor(spent: number, limit: number) {
    super(
      `Недостаточно дневного бюджета платформы: ${spent.toFixed(2)} ₽ из ${limit.toFixed(2)} ₽. Лимит считается по календарному дню Europe/Moscow.`,
    );
    this.spent = spent;
    this.limit = limit;
    this.name = "DailyLimitError";
  }
}

function amountOf(result: unknown) {
  const row = rowsOf(result)[0];
  return Number(row?.total ?? 0);
}

export async function spendRub(userId: string, scope: "today" | "all") {
  const where =
    scope === "today"
      ? sql`user_id = ${userId} and (created_at at time zone 'Europe/Moscow')::date = (now() at time zone 'Europe/Moscow')::date`
      : sql`user_id = ${userId}`;
  const result = await getDb().execute(
    sql`select coalesce(sum(cost_rub), 0)::float8 as total from usage_logs where ${where}`,
  );
  return amountOf(result);
}

export function globalDailyLimitRub(sessionLimit: number) {
  return sessionLimit * 10;
}

// Only compatible embeddings currently have a metered platform tariff.
// Personal keys, local models and simulated demo prices never draw on it.
const billableToday = sql`provider='openai-compatible' and (created_at at time zone 'Europe/Moscow')::date = (now() at time zone 'Europe/Moscow')::date`;
export async function spendToday() {
  return amountOf(
    await getDb().execute(
      sql`select coalesce(sum(cost_rub),0) as total from usage_logs where ${billableToday}`,
    ),
  );
}

async function platformToday(userId: string) {
  return amountOf(
    await getDb().execute(
      sql`select coalesce(sum(cost_rub),0) as total from usage_logs where user_id=${userId} and ${billableToday}`,
    ),
  );
}

export async function assertWithinDailyLimit(userId: string) {
  const limit = getEnv().DAILY_LIMIT_RUB;
  const spent = await platformToday(userId);
  if (spent >= limit) throw new DailyLimitError(spent, limit);
  const global = await spendToday();
  if (global >= globalDailyLimitRub(limit)) throw new DailyLimitError(global, globalDailyLimitRub(limit));
}

function embeddingPrice(inputTokens: number) {
  return costRub({ kind: "embed", provider: "openai-compatible", inputTokens, outputTokens: 0 });
}

// Reserve an estimate before network I/O. Serialise only the short accounting
// transaction. If a process stops mid-request the estimate counts until midnight.
export async function reserveEmbedding(userId: string, model: string, bytes: number, requestId: string) {
  const limit = getEnv().DAILY_LIMIT_RUB;
  const price = embeddingPrice(bytes);
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(88223,1)`);
    const [row] = rowsOf(
      await tx.execute(
        sql`select coalesce(sum(cost_rub),0) as total,coalesce(sum(cost_rub) filter(where user_id=${userId}),0) as personal from usage_logs where ${billableToday}`,
      ),
    );
    const personal = Number(row.personal),
      total = Number(row.total);
    if (personal >= limit || personal + price > limit) throw new DailyLimitError(personal, limit);
    if (total >= globalDailyLimitRub(limit) || total + price > globalDailyLimitRub(limit))
      throw new DailyLimitError(total, globalDailyLimitRub(limit));
    const id = crypto.randomUUID();
    await tx.insert(usageLogs).values({
      id,
      userId,
      provider: "openai-compatible",
      model,
      kind: "embed",
      costRub: price,
      inputTokens: 0,
      outputTokens: 0,
      latencyMs: 0,
      requestId,
    });
    return id;
  });
}

export async function settleEmbedding(id: string, inputTokens: number, latencyMs: number) {
  await getDb()
    .update(usageLogs)
    .set({ inputTokens, costRub: embeddingPrice(inputTokens), latencyMs })
    .where(eq(usageLogs.id, id))
    .catch(() => logger.error({ usageId: id }, "embedding settlement failed, keeping reserved estimate"));
}

export async function recordUsage(
  entry: {
    userId: string;
    kind: UsageKind;
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
    requestId: string;
  },
  id: string = crypto.randomUUID(),
) {
  const price = costRub(entry);
  await getDb()
    .insert(usageLogs)
    .values({ id, ...entry, costRub: price })
    .onConflictDoNothing({ target: usageLogs.id });
  return price;
}

export type { UsageBreakdown };

function periodWhere(userId: string, days: number) {
  const offset = days - 1;
  return sql`user_id = ${userId} and (created_at at time zone 'Europe/Moscow')::date >= ((now() at time zone 'Europe/Moscow')::date - ${offset}::int)`;
}

export async function usageSummary(
  userId: string,
  days: 1 | 7 | 30 = 7,
  allTime = false,
): Promise<UsageSummary> {
  const env = getEnv();
  const db = getDb();
  const today = await spendRub(userId, "today");
  const total = await spendRub(userId, "all");
  const period = allTime ? sql`user_id = ${userId}` : periodWhere(userId, days);
  const byProvider = rowsOf(
    await db.execute(sql`
      select provider as key, coalesce(sum(cost_rub), 0)::float8 as cost, count(*)::int as requests,
             coalesce(sum(input_tokens + output_tokens), 0)::int as tokens
      from usage_logs
      where ${period}
      group by provider
      order by cost desc
    `),
  );
  const byKind = rowsOf(
    await db.execute(sql`
      select kind as key, coalesce(sum(cost_rub), 0)::float8 as cost, count(*)::int as requests,
             coalesce(sum(input_tokens + output_tokens), 0)::int as tokens
      from usage_logs
      where ${period}
      group by kind
      order by cost desc
    `),
  );
  const byDayRows = rowsOf(
    await db.execute(sql`
      select to_char((created_at at time zone 'Europe/Moscow')::date, 'YYYY-MM-DD') as day,
             coalesce(sum(cost_rub), 0)::float8 as cost,
             count(*)::int as requests,
             coalesce(sum(input_tokens + output_tokens), 0)::int as tokens
      from usage_logs
      where ${period}
      group by 1
      order by 1
    `),
  );
  const byDay = fillDays(days, byDayRows.map(mapDay));
  const periodCost = byDay.reduce((sum, day) => sum + day.costRub, 0);
  const periodRequests = byDay.reduce((sum, day) => sum + day.requests, 0);
  return {
    today,
    platformToday: await platformToday(userId),
    total,
    limit: env.DAILY_LIMIT_RUB,
    days,
    periodCost,
    periodRequests,
    byProvider: byProvider.map(mapBreakdown).map((row) => ({ ...row, key: publicUsageKey(row.key) })),
    byKind: byKind.map(mapBreakdown),
    byDay,
  };
}

function publicUsageKey(key: string) {
  if (/openrouter|nvidia|google\/|z-ai\/|gemma-|nemotron|glm-|https?:\/\//i.test(key)) return "platform";
  return key;
}

function mapBreakdown(row: Record<string, unknown>): UsageBreakdown {
  return {
    key: String(row.key),
    costRub: Number(row.cost ?? 0),
    requests: Number(row.requests ?? 0),
    tokens: Number(row.tokens ?? 0),
  };
}

function mapDay(row: Record<string, unknown>): UsageDay {
  return {
    day: String(row.day),
    costRub: Number(row.cost ?? 0),
    requests: Number(row.requests ?? 0),
    tokens: Number(row.tokens ?? 0),
  };
}

function fillDays(days: number, rows: UsageDay[]) {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const filled: UsageDay[] = [];
  const today = moscowToday();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - offset);
    const key = date.toISOString().slice(0, 10);
    filled.push(byDay.get(key) ?? { day: key, costRub: 0, requests: 0, tokens: 0 });
  }
  return filled;
}

function moscowToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return new Date(`${parts}T00:00:00.000Z`);
}
