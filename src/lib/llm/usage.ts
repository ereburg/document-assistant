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
    super(
      `Дневной лимит расходов исчерпан: ${spent.toFixed(2)} ₽ из ${limit.toFixed(2)} ₽. Лимит считается по календарному дню Europe/Moscow.`,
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

export async function spendRub(sessionId: string, scope: "today" | "all") {
  const where =
    scope === "today"
      ? sql`session_id = ${sessionId} and (created_at at time zone 'Europe/Moscow')::date = (now() at time zone 'Europe/Moscow')::date`
      : sql`session_id = ${sessionId}`;
  const result = await getDb().execute(
    sql`select coalesce(sum(cost_rub), 0)::float8 as total from usage_logs where ${where}`,
  );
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
  await getDb()
    .insert(usageLogs)
    .values({ ...entry, costRub: price });
  return price;
}

export type UsageBreakdown = {
  key: string;
  costRub: number;
  requests: number;
};

export async function usageSummary(sessionId: string) {
  // Both breakdowns and totals use the same snapshot and Moscow date.
  const rows = rowsOf(
    await getDb().execute(sql`
    with entries as (
      select provider, kind, cost_rub,
        (created_at at time zone 'Europe/Moscow')::date = (now() at time zone 'Europe/Moscow')::date as today
      from usage_logs where session_id = ${sessionId}
    )
    select provider, kind, sum(cost_rub)::float8 as cost, count(*)::int as requests,
      coalesce(sum(cost_rub) filter (where today), 0)::float8 as daily,
      (count(*) filter (where today))::int as daily_requests
    from entries group by grouping sets ((provider), (kind), ())
    order by cost desc
  `),
  );
  const totals = rows.find((row) => row.provider === null && row.kind === null);
  function breakdown(column: "kind" | "provider", today = false): UsageBreakdown[] {
    return rows
      .filter((row) => row[column] != null && (!today || Number(row.daily_requests) > 0))
      .map((row) => ({
        key: String(row[column]),
        costRub: Number(today ? row.daily : row.cost),
        requests: Number(today ? row.daily_requests : row.requests),
      }))
      .sort((a, b) => b.costRub - a.costRub || a.key.localeCompare(b.key));
  }
  return {
    today: Number(totals?.daily ?? 0),
    total: Number(totals?.cost ?? 0),
    limit: getEnv().DAILY_LIMIT_RUB,
    byProvider: breakdown("provider"),
    byKind: breakdown("kind"),
    todayBreakdown: { byProvider: breakdown("provider", true), byKind: breakdown("kind", true) },
  };
}
