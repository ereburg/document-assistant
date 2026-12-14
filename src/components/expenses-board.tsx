"use client";

import { useEffect, useState } from "react";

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
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="mb-1 flex justify-between text-sm">
            <span>{kindLabel[row.key] ?? row.key}</span>
            <span className="text-muted-foreground">
              {money(row.costRub)} · {row.requests}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(4, (row.costRub / max) * 100)}%` }} />
          </div>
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

  if (failed) return <p className="text-danger">Не удалось прочитать журнал расходов. Проверьте подключение к базе.</p>;
  if (!summary) return <p className="text-muted-foreground">Считаю расходы…</p>;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl tracking-tight">Расходы</h1>
        <p className="mt-1 text-sm text-muted-foreground">Оценка по таблице в коде, не счёт провайдера. День считается по Europe/Moscow.</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-3xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Сегодня</p>
          <p className="mt-1 text-2xl">{money(summary.today)}</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">За всё время</p>
          <p className="mt-1 text-2xl">{money(summary.total)}</p>
        </article>
        <article className="rounded-3xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Лимит на день</p>
          <p className="mt-1 text-2xl">{money(summary.limit)}</p>
        </article>
      </div>
      <section className="rounded-3xl border border-border bg-card p-5">
        <h2 className="mb-4 text-xl">По провайдерам</h2>
        <Bars rows={summary.byProvider} />
      </section>
      <section className="rounded-3xl border border-border bg-card p-5">
        <h2 className="mb-4 text-xl">По типу запроса</h2>
        <Bars rows={summary.byKind} />
      </section>
    </div>
  );
}
