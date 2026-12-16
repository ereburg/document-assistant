"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { UsageSummary } from "@/entities/usage/model/types";
import { formatRub } from "@/entities/usage/lib/format-rub";
import { readApiError } from "@/shared/api/errors";
import { routes } from "@/shared/config/routes";
import { Button } from "@/shared/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/shared/ui/chart";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/shared/ui/empty";
import { Progress } from "@/shared/ui/progress";
import Link from "next/link";

const periods = [
  { id: 1, label: "Сегодня" },
  { id: 7, label: "7 дней" },
  { id: 30, label: "30 дней" },
] as const;

const kindLabel: Record<string, string> = {
  chat: "Ответы",
  embed: "Эмбеддинги",
  tool: "Заявки",
  demo: "Демо",
  yandex: "YandexGPT",
  gigachat: "GigaChat",
  "openai-compatible": "OpenAI-compatible",
  ollama: "Ollama",
  local: "Локальные эмбеддинги",
};

const chartConfig = {
  cost: { label: "Стоимость", color: "var(--chart-1)" },
} satisfies ChartConfig;

export function ExpensesPage() {
  const [days, setDays] = useState<(typeof periods)[number]["id"]>(7);
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/usage?days=${days}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readApiError(response, "Не удалось загрузить расходы"));
        return (await response.json()) as UsageSummary;
      })
      .then((body) => {
        if (!cancelled) {
          setSummary(body);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Не удалось загрузить расходы");
      });
    return () => {
      cancelled = true;
    };
  }, [days]);

  const share = summary && summary.limit > 0 ? Math.min(100, (summary.today / summary.limit) * 100) : 0;
  const average = summary && summary.periodRequests > 0 ? summary.periodCost / summary.periodRequests : 0;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl leading-8 font-semibold tracking-[-0.015em]">Расходы</h1>
            <p className="mt-1 text-sm text-muted-foreground">Оценка по таблице тарифов, не счёт провайдера. День считается по Europe/Moscow.</p>
          </div>
          <div className="flex rounded-full bg-secondary p-1" role="tablist" aria-label="Период">
            {periods.map((period) => (
              <button
                key={period.id}
                type="button"
                role="tab"
                aria-selected={days === period.id}
                className={`rounded-full px-3 py-1 text-sm ${days === period.id ? "bg-background shadow-xs" : "text-muted-foreground"}`}
                onClick={() => setDays(period.id)}
              >
                {period.label}
              </button>
            ))}
          </div>
        </div>
        {error ? (
          <div className="rounded-xl border border-destructive/30 px-4 py-3 text-sm" role="alert">
            {error}
          </div>
        ) : null}
        {summary ? (
          <>
            <div className="grid gap-3 md:grid-cols-4">
              <article className="rounded-xl border border-border p-4 md:col-span-2">
                <p className="text-sm text-muted-foreground">Сегодня</p>
                <p className="mt-1 font-mono text-[28px] leading-9">{formatRub(summary.today)}</p>
                <Progress value={share} className="mt-3" aria-label="Доля дневного лимита" />
                <p className="mt-2 text-xs text-muted-foreground">
                  {formatRub(summary.today)} из {formatRub(summary.limit)}
                </p>
              </article>
              <article className="rounded-xl border border-border p-4">
                <p className="text-sm text-muted-foreground">За всё время</p>
                <p className="mt-2 font-mono text-xl">{formatRub(summary.total)}</p>
              </article>
              <article className="rounded-xl border border-border p-4">
                <p className="text-sm text-muted-foreground">Запросов за период</p>
                <p className="mt-2 font-mono text-xl">{summary.periodRequests}</p>
                <p className="mt-1 text-xs text-muted-foreground">Средняя стоимость {formatRub(average)}</p>
              </article>
            </div>
            {summary.periodRequests === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyTitle>Расходы появятся после первого вопроса</EmptyTitle>
                  <EmptyDescription>Демо-ответы тоже пишутся в журнал как оценка, а не как счёт.</EmptyDescription>
                </EmptyHeader>
                <Button asChild variant="outline">
                  <Link href={routes.chat}>Перейти в чат</Link>
                </Button>
              </Empty>
            ) : (
              <div className="rounded-xl border border-border p-4">
                <h2 className="mb-3 text-sm font-medium">По дням</h2>
                <ChartContainer config={chartConfig} className="h-[200px] w-full">
                  <BarChart data={summary.byDay.map((day) => ({ label: day.day.slice(5), cost: day.costRub }))}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} />
                    <YAxis hide />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="cost" fill="var(--chart-1)" radius={4} minPointSize={2} />
                  </BarChart>
                </ChartContainer>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <Breakdown title="По провайдерам" rows={summary.byProvider} />
              <Breakdown title="По типу запроса" rows={summary.byKind} />
            </div>
          </>
        ) : (
          <div className="h-40 animate-pulse rounded-xl bg-muted" aria-label="Загружаю расходы" />
        )}
      </div>
    </div>
  );
}

function Breakdown({ title, rows }: { title: string; rows: UsageSummary["byProvider"] }) {
  const max = Math.max(...rows.map((row) => row.costRub), 0.0001);
  return (
    <section className="rounded-xl border border-border p-4">
      <h2 className="mb-3 text-sm font-medium">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">За выбранный период записей нет.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="pb-2 font-medium"> </th>
              <th className="pb-2 font-medium">Запросов</th>
              <th className="pb-2 font-medium">Токены</th>
              <th className="pb-2 font-medium">Стоимость</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-border">
                <td className="py-2">
                  {kindLabel[row.key] ?? row.key}
                  <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full bg-chart-2" style={{ width: `${Math.max(4, (row.costRub / max) * 100)}%` }} />
                  </div>
                </td>
                <td className="py-2 font-mono text-xs">{row.requests}</td>
                <td className="py-2 font-mono text-xs">{row.tokens}</td>
                <td className="py-2 font-mono text-xs">{formatRub(row.costRub)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
