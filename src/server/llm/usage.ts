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

type Report = UsageSummary & { todayBreakdown: Pick<UsageSummary, "byKind" | "byProvider"> };

function add(target: Map<string, UsageBreakdown>, key: string, values: Omit<UsageBreakdown, "key">) {
  const row = target.get(key) ?? { key, costRub: 0, requests: 0, tokens: 0 };
  row.costRub += values.costRub;
  row.requests += values.requests;
  row.tokens += values.tokens;
  target.set(key, row);
}
function sorted(map: Map<string, UsageBreakdown>) {
  return [...map.values()].sort((a, b) => b.costRub - a.costRub || a.key.localeCompare(b.key));
}

export async function usageSummary(userId: string, days: 1 | 7 | 30 = 7, allTime = false): Promise<Report> {
  // Retain day granularity only within the chart window. Earlier rows still
  // contribute to lifetime totals, without transferring every historical day.
  const todayKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const byDay: UsageDay[] = Array.from({ length: days }, (_, index) => {
    const date = new Date(todayKey + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + index - days + 1);
    return { day: date.toISOString().slice(0, 10), costRub: 0, requests: 0, tokens: 0 };
  });
  const first = byDay[0].day + "T00:00:00+03:00";
  const rows = rowsOf(
    await getDb().execute(sql`
      select provider, kind,
             case when created_at >= ${first}::timestamptz
               then to_char(created_at at time zone 'Europe/Moscow', 'YYYY-MM-DD')
             end as day,
             sum(cost_rub) as cost, count(*) as requests, sum(input_tokens + output_tokens) as tokens
      from usage_logs
      where user_id = ${userId}
      group by 1, 2, 3`),
  );
  const providers = new Map<string, UsageBreakdown>(),
    kinds = new Map<string, UsageBreakdown>();
  const todayProviders = new Map<string, UsageBreakdown>(),
    todayKinds = new Map<string, UsageBreakdown>();
  const chart = new Map(byDay.map((day) => [day.day, day]));
  let total = 0,
    platformToday = 0;
  for (const row of rows) {
    const values = { costRub: Number(row.cost), requests: Number(row.requests), tokens: Number(row.tokens) };
    total += values.costRub;
    const day = chart.get(String(row.day));
    if (!allTime && !day) continue;
    const provider = publicUsageKey(String(row.provider));
    const kind = String(row.kind);
    add(providers, provider, values);
    add(kinds, kind, values);
    if (!day) continue;
    day.costRub += values.costRub;
    day.requests += values.requests;
    day.tokens += values.tokens;
    if (day.day === todayKey) {
      if (row.provider === "openai-compatible") platformToday += values.costRub;
      add(todayProviders, provider, values);
      add(todayKinds, kind, values);
    }
  }
  return {
    today: byDay[days - 1].costRub,
    total,
    platformToday,
    days,
    limit: getEnv().DAILY_LIMIT_RUB,
    periodCost: byDay.reduce((sum, d) => sum + d.costRub, 0),
    periodRequests: byDay.reduce((sum, d) => sum + d.requests, 0),
    byDay,
    byProvider: sorted(providers),
    byKind: sorted(kinds),
    todayBreakdown: { byProvider: sorted(todayProviders), byKind: sorted(todayKinds) },
  };
}

function publicUsageKey(key: string) {
  if (/openrouter|nvidia|google\/|z-ai\/|gemma-|nemotron|glm-|https?:\/\//i.test(key)) return "platform";
  return key;
}
