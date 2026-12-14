"use client";

import { motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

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

function toneOf(status: string): "ready" | "failed" | "progress" {
  if (status === "ready") return "ready";
  if (status === "failed") return "failed";
  return "progress";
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
    <MotionConfig reducedMotion="user">
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl tracking-tight">Документы</h1>
          <p className="mt-2 max-w-xl text-muted-foreground">
            PDF, DOCX или Markdown до 10 МБ. Файл разбирается, режется на фрагменты и получает эмбеддинги.
          </p>
        </div>
        <label className="inline-flex cursor-pointer">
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
          <span className="inline-flex h-10 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-foreground">
            {uploading ? "Загружаю…" : "Загрузить файл"}
          </span>
        </label>
      </div>

      {error ? <p className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger">{error}</p> : null}
      {pending ? <p className="text-sm text-muted-foreground">Обновляю статусы…</p> : null}

      {rows === null ? (
        <div className="space-y-3" aria-hidden="true">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-20 animate-pulse rounded-3xl bg-muted" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <section className="rounded-3xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <h2 className="text-3xl">Пока пусто</h2>
          <p className="mx-auto mt-3 max-w-md text-muted-foreground">
            Загрузите правила, тарифы или заметку. Для проверки подойдут файлы из каталога eval/docs: это вымышленная сеть клиник «Северная».
          </p>
        </section>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <motion.li
              key={row.id}
              className="rounded-3xl border border-border bg-card px-5 py-4"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link href={`/documents/${row.id}`} className="text-lg font-medium hover:underline">
                    {row.title}
                  </Link>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {formatSize(row.sizeBytes)}
                    {row.pageCount ? ` · ${row.pageCount} стр.` : ""}
                    {row.demo ? " · демо" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={toneOf(row.status)}>{labels[row.status] ?? row.status}</Badge>
                  {row.demo ? null : (
                    <Button type="button" variant="ghost" size="sm" onClick={() => void onDelete(row.id)}>
                      Удалить
                    </Button>
                  )}
                </div>
              </div>
              {row.error ? <p className="mt-3 text-sm text-danger">{row.error}</p> : null}
            </motion.li>
          ))}
        </ul>
      )}
    </div>
    </MotionConfig>
  );
}
