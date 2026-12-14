"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

type Breakdown = { key: string; costRub: number; requests: number };

type Summary = {
  today: number;
  total: number;
  limit: number;
  byProvider: Breakdown[];
  byKind: Breakdown[];
};

const kindLabel: Record<string, string> = {
  chat: "ответы",
  embed: "эмбеддинги",
  tool: "заявки",
};

function money(value: number) {
  return `${value.toFixed(2)} ₽`;
}

function Bars({ rows }: { rows: Breakdown[] }) {
  const max = Math.max(...rows.map((row) => row.costRub), 0.0001);
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Пока нет записей.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.key} className="flex flex-col gap-1">
          <div className="flex min-w-0 justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{kindLabel[row.key] ?? row.key}</span>
            <span className="shrink-0 text-muted-foreground">
              {money(row.costRub)} · {row.requests}
            </span>
          </div>
          <Progress value={Math.max(4, (row.costRub / max) * 100)} />
        </li>
      ))}
    </ul>
  );
}

export function ExpensesBoard() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void fetch("/api/usage")
      .then((response) => {
        if (!response.ok) throw new Error("usage");
        return response.json() as Promise<Summary>;
      })
      .then(setSummary)
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Расходы</AlertTitle>
        <AlertDescription>Не удалось прочитать журнал расходов. Проверьте подключение к базе.</AlertDescription>
      </Alert>
    );
  }
  if (!summary) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <span className="sr-only">Считаю расходы…</span>
        <Skeleton className="h-10 w-48" />
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl tracking-tight">Расходы</h1>
        <p className="text-sm text-muted-foreground">Оценка по таблице в коде, не счёт провайдера. День считается по Europe/Moscow.</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Сегодня</CardDescription>
            <CardTitle className="text-2xl">{money(summary.today)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>За всё время</CardDescription>
            <CardTitle className="text-2xl">{money(summary.total)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Лимит на день</CardDescription>
            <CardTitle className="text-2xl">{money(summary.limit)}</CardTitle>
          </CardHeader>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl">По провайдерам</CardTitle>
        </CardHeader>
        <CardContent>
          <Bars rows={summary.byProvider} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl">По типу запроса</CardTitle>
        </CardHeader>
        <CardContent>
          <Bars rows={summary.byKind} />
        </CardContent>
      </Card>
    </div>
  );
}
