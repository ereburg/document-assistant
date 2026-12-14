import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { rowsOf } from "@/lib/db/rows";
import { usageLogs } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { costRub, type UsageKind } from "./pricing";

export type { UsageKind };

export class DailyLimitError extends Error {
  readonly spent: number;
  readonly limit: number;

  constructor(spent: number, limit: number) {
    super(`Дневной лимит расходов исчерпан: ${spent.toFixed(2)} ₽ из ${limit.toFixed(2)} ₽. Лимит считается по календарному дню Europe/Moscow.`);
    this.spent = spent;
    this.limit = limit;
    this.name = "DailyLimitError";
  }
}

function amountOf(result: unknown) {
  const row = rowsOf(result)[0];
  return Number(row?.total ?? 0);
}

export async function spendRub(sessionId: string, scope: "today" | "all") {
  const where =
    scope === "today"
      ? sql`session_id = ${sessionId} and (created_at at time zone 'Europe/Moscow')::date = (now() at time zone 'Europe/Moscow')::date`
      : sql`session_id = ${sessionId}`;
  const result = await getDb().execute(sql`select coalesce(sum(cost_rub), 0)::float8 as total from usage_logs where ${where}`);
  return amountOf(result);
}

export async function assertWithinDailyLimit(sessionId: string) {
  const env = getEnv();
  const spent = await spendRub(sessionId, "today");
  if (spent >= env.DAILY_LIMIT_RUB) throw new DailyLimitError(spent, env.DAILY_LIMIT_RUB);
  return spent;
}

export async function recordUsage(entry: {
  sessionId: string;
  kind: UsageKind;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  requestId: string;
}) {
  const price = costRub(entry);
  await getDb().insert(usageLogs).values({ ...entry, costRub: price });
  return price;
}

export type UsageBreakdown = {
  key: string;
  costRub: number;
  requests: number;
};

export async function usageSummary(sessionId: string) {
  const env = getEnv();
  const db = getDb();
  const today = await spendRub(sessionId, "today");
  const total = await spendRub(sessionId, "all");
  const byProvider = rowsOf(
    await db.execute(sql`
      select provider as key, coalesce(sum(cost_rub), 0)::float8 as cost, count(*)::int as requests
      from usage_logs
      where session_id = ${sessionId}
      group by provider
      order by cost desc
    `),
  );
  const byKind = rowsOf(
    await db.execute(sql`
      select kind as key, coalesce(sum(cost_rub), 0)::float8 as cost, count(*)::int as requests
      from usage_logs
      where session_id = ${sessionId}
      group by kind
      order by cost desc
    `),
  );
  return {
    today,
    total,
    limit: env.DAILY_LIMIT_RUB,
    byProvider: byProvider.map(mapBreakdown),
    byKind: byKind.map(mapBreakdown),
  };
}

function mapBreakdown(row: Record<string, unknown>): UsageBreakdown {
  return {
    key: String(row.key),
    costRub: Number(row.cost ?? 0),
    requests: Number(row.requests ?? 0),
  };
}
