"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";

type ChunkRow = {
  id: string;
  idx: number;
  content: string;
  heading: string | null;
  page: number | null;
  tokenCount: number;
};

type Payload = {
  document: {
    id: string;
    title: string;
    status: string;
    error: string | null;
  };
  chunks: ChunkRow[];
};

export function DocumentDetail({ id }: { id: string }) {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const response = await fetch(`/api/documents/${id}`, { cache: "no-store" });
      if (!response.ok) {
        if (!cancelled) setError("Документ не найден");
        return;
      }
      const body = (await response.json()) as Payload;
      if (!cancelled) setPayload(body);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (error) return <p className="text-danger">{error}</p>;
  if (!payload) return <div className="h-40 animate-pulse rounded-3xl bg-muted" />;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/documents" className="text-sm text-muted-foreground hover:underline">
          Все документы
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-4xl tracking-tight">{payload.document.title}</h1>
          <Badge tone={payload.document.status === "ready" ? "ready" : payload.document.status === "failed" ? "failed" : "progress"}>
            {payload.document.status}
          </Badge>
        </div>
        {payload.document.error ? <p className="mt-3 text-sm text-danger">{payload.document.error}</p> : null}
      </div>
      {payload.chunks.length === 0 ? (
        <p className="text-muted-foreground">Фрагментов пока нет. Если статус ещё не «ready», вернитесь к списку: он обновляется сам.</p>
      ) : (
        <ol className="space-y-3">
          {payload.chunks.map((chunk) => (
            <li key={chunk.id} className="rounded-3xl border border-border bg-card px-5 py-4">
              <p className="text-xs text-muted-foreground">
                Фрагмент {chunk.idx + 1}
                {chunk.page ? ` · стр. ${chunk.page}` : ""}
                {chunk.heading ? ` · ${chunk.heading}` : ""}
                {` · ~${chunk.tokenCount} ток.`}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{chunk.content}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
