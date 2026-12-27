"use client";

import { CalendarDays, Layers, Info } from "lucide-react";
import { useState } from "react";
import type { z } from "zod";
import { usageResponse } from "@/entities/chat-message/model/contracts";
import { money, percent } from "@/entities/chat-message/model/display";
import { ResourceError } from "@/shared/ui/context/resource-error";
import { useResource } from "@/shared/lib/use-resource";
import { Button } from "@/shared/ui/context/button";
import { Progress } from "@/shared/ui/progress";
import { Skeleton } from "@/shared/ui/context/skeleton";

type Summary = z.infer<typeof usageResponse>;
const kinds: Record<string, string> = { chat: "Ответы", embed: "Индексация и поиск", tool: "Заявки" };

function Bars({
  title,
  rows,
  total,
  labels,
}: {
  title: string;
  rows: Summary["byKind"];
  total: number;
  labels?: Record<string, string>;
}) {
  return (
    <section className="min-w-0">
      <h3 className="text-[19px]">{title}</h3>
      <ul className="text-sm">
        {rows.map((row) => (
          <li key={row.key} className="cost-row">
            <div className="flex flex-wrap items-baseline justify-between gap-1">
              <span className="wrap-anywhere">{labels?.[row.key] ?? row.key}</span>
              <span className="mr-auto text-xs text-muted-foreground">
                · {row.requests}
                <span className="sr-only"> запросов</span>
              </span>
              <strong>{money(row.costRub)}</strong>
            </div>
            <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: percent(row.costRub, total) + "%" }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SummaryView({ data }: { data: Summary }) {
  const [daily, setDaily] = useState(true);
  const rows = daily ? data.todayBreakdown : data;
  const total = daily ? data.today : data.total;
  const spent = data.platformToday ?? data.today;
  const remaining = data.limit - spent;
  return (
    <>
      <div className="budget">
        <section>
          <h2>
            <CalendarDays size={17} />
            Сегодня
          </h2>
          <p className="amount">{money(data.today)}</p>
          {spent !== data.today && <p>Из бюджета платформы — {money(spent)}</p>}
          <Progress
            aria-label="Дневной лимит"
            aria-valuetext={money(spent) + " из " + money(data.limit)}
            value={percent(spent, data.limit)}
          />
          <div className="mt-3 flex flex-wrap justify-between gap-1">
            <span className={remaining > 0 ? undefined : "text-destructive"}>
              {remaining > 0
                ? "Осталось " + money(remaining)
                : remaining === 0
                  ? "Лимит исчерпан"
                  : "Лимит превышен на " + money(-remaining)}
            </span>
            <span>Лимит {money(data.limit)}</span>
          </div>
        </section>
        <section>
          <h2>
            <Layers size={17} />
            За всё время
          </h2>
          <p className="amount">{money(data.total)}</p>
          <p>Запросов — {data.byProvider.reduce((sum, item) => sum + item.requests, 0)}</p>
        </section>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[19px]">Детализация</h2>
        <div role="group" aria-label="Период детализации" className="period flex rounded-xl bg-muted p-1">
          {[true, false].map((day) => (
            <Button
              key={String(day)}
              size="sm"
              variant="ghost"
              aria-pressed={daily === day}
              onClick={() => setDaily(day)}
            >
              {day ? "Сегодня" : "За всё время"}
            </Button>
          ))}
        </div>
      </div>
      <div aria-live="polite" className="breakdown grid md:grid-cols-2">
        {rows.byProvider.length ? (
          <>
            <Bars title="По провайдерам" rows={rows.byProvider} total={total} />
            <Bars title="По типу запроса" rows={rows.byKind} labels={kinds} total={total} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">За этот период запросов не было.</p>
        )}
      </div>
    </>
  );
}

export function ExpensesBoard() {
  const { data, error, refresh } = useResource("/api/usage", usageResponse, "Не удалось загрузить расходы");
  return (
    <div className="costs flex flex-col gap-6 tabular-nums">
      <h1>Расходы</h1>
      {error && <ResourceError message={error} retry={refresh} />}
      {!data && !error && (
        <div role="status" className="space-y-4">
          <span className="sr-only">Считаю расходы</span>
          <Skeleton className="h-40" />
          <Skeleton className="h-56" />
        </div>
      )}
      {data && <SummaryView data={data} />}
      <p className="flex items-start gap-3 border-t border-border pt-5 text-[13px] text-muted-foreground">
        <Info size={16} className="shrink-0" />
        Расходы рассчитаны по тарифам приложения. Дневной лимит обновляется в полночь по Москве.
      </p>
    </div>
  );
}
