"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

type DocumentRow = {
  id: string;
  title: string;
  status: string;
  error: string | null;
  sizeBytes: number;
  pageCount: number | null;
  demo: boolean;
  createdAt: string;
};

const labels: Record<string, string> = {
  queued: "в очереди",
  parsing: "читаю текст",
  embedding: "считаю эмбеддинги",
  ready: "готов",
  failed: "ошибка",
};

function badgeVariant(status: string): "default" | "destructive" | "secondary" {
  if (status === "ready") return "default";
  if (status === "failed") return "destructive";
  return "secondary";
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function DocumentsBrowser() {
  const [rows, setRows] = useState<DocumentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function load() {
    const response = await fetch("/api/documents", { cache: "no-store" });
    if (!response.ok) {
      setError("Не удалось загрузить список документов");
      return;
    }
    const body = (await response.json()) as { documents: DocumentRow[] };
    setRows(body.documents);
    setError(null);
  }

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    async function tick() {
      try {
        await load();
      } catch {
        if (!cancelled) setError("Нет связи со сервером");
      }
      if (cancelled) return;
      timer = setTimeout(tick, 2000);
    }
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const pending = rows?.some((row) => row.status === "queued" || row.status === "parsing" || row.status === "embedding");

  async function onUpload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/documents", { method: "POST", body: form });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "Не удалось загрузить файл");
        return;
      }
      await load();
    } catch {
      setError("Не удалось загрузить файл");
    } finally {
      setUploading(false);
    }
  }

  async function onDelete(id: string) {
    const response = await fetch("/api/documents", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (!response.ok) {
      setError("Не удалось удалить документ");
      return;
    }
    await load();
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl tracking-tight">Документы</h1>
          <p className="max-w-xl text-muted-foreground">PDF, DOCX или Markdown до 10 МБ. Файл разбирается, режется на фрагменты и получает эмбеддинги.</p>
        </div>
        <Button asChild disabled={uploading}>
          <label>
            <input
              className="sr-only"
              type="file"
              accept=".pdf,.docx,.md,.markdown,application/pdf,text/markdown"
              disabled={uploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void onUpload(file);
              }}
            />
            {uploading ? <Spinner data-icon="inline-start" aria-label="Загружаю" /> : null}
            {uploading ? "Загружаю…" : "Загрузить файл"}
          </label>
        </Button>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Не получилось</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {pending ? <p className="text-sm text-muted-foreground">Обновляю статусы…</p> : null}

      {rows === null ? (
        <div className="flex flex-col gap-3" aria-hidden="true">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-20" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle className="font-serif text-3xl">Пока пусто</EmptyTitle>
            <EmptyDescription>
              Загрузите правила, тарифы или заметку. Для проверки подойдут файлы из каталога eval/docs: это вымышленная сеть клиник «Северная».
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.id}>
              <Card className="py-4">
                <CardHeader className="px-5">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <CardTitle className="break-words">
                        <Link href={`/documents/${row.id}`} className="hover:underline">
                          {row.title}
                        </Link>
                      </CardTitle>
                      <CardDescription>
                        {formatSize(row.sizeBytes)}
                        {row.pageCount ? ` · ${row.pageCount} стр.` : ""}
                        {row.demo ? " · демо" : ""}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={badgeVariant(row.status)}>{labels[row.status] ?? row.status}</Badge>
                      {row.demo ? null : (
                        <Button type="button" variant="ghost" size="sm" onClick={() => void onDelete(row.id)}>
                          Удалить
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>
                {row.error ? (
                  <CardContent className="px-5">
                    <p className="text-sm text-destructive">{row.error}</p>
                  </CardContent>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
