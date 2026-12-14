"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";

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

function badgeVariant(status: string): "default" | "destructive" | "secondary" {
  if (status === "ready") return "default";
  if (status === "failed") return "destructive";
  return "secondary";
}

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

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (!payload) return <Skeleton className="h-40" />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Button asChild variant="link" className="h-auto w-fit px-0">
          <Link href="/documents">Все документы</Link>
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-4xl tracking-tight">{payload.document.title}</h1>
          <Badge variant={badgeVariant(payload.document.status)}>{payload.document.status}</Badge>
        </div>
        {payload.document.error ? <p className="text-sm text-destructive">{payload.document.error}</p> : null}
      </div>
      {payload.chunks.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Фрагментов пока нет</EmptyTitle>
            <EmptyDescription>Если статус ещё не «ready», вернитесь к списку: он обновляется сам.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ol className="flex flex-col gap-3">
          {payload.chunks.map((chunk) => (
            <li key={chunk.id}>
              <Card className="py-4">
                <CardHeader className="px-5">
                  <CardDescription>
                    Фрагмент {chunk.idx + 1}
                    {chunk.page ? ` · стр. ${chunk.page}` : ""}
                    {chunk.heading ? ` · ${chunk.heading}` : ""}
                    {` · ~${chunk.tokenCount} ток.`}
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-5">
                  <p className="whitespace-pre-wrap text-sm leading-6">{chunk.content}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
