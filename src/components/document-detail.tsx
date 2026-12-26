"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { DocumentReader } from "./document-reader";
import { DocumentStatus, DocumentProgress } from "./document-status";
import { useResource } from "./use-resource";
import { ResourceError } from "./resource-error";
import { fileInfo, pending } from "@/lib/display";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";

import type { z } from "zod";
import { documentDetail } from "@/lib/contracts";

type Payload = z.infer<typeof documentDetail>;

const indexing = (data: Payload) => pending(data.document);

function onFragmentChange(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

export function DocumentDetail({ id }: { id: string }) {
  const fragment = useSyncExternalStore(
    onFragmentChange,
    () => location.hash.slice(1),
    () => "",
  );
  const {
    data: payload,
    error,
    refresh,
  } = useResource(`/api/documents/${id}`, documentDetail, "Не удалось открыть документ", indexing);
  const ready = payload?.document.status === "ready";

  if (
    payload &&
    ((ready && payload.chunks.length) ||
      (payload.document.originalPdf && payload.document.pageCount && payload.document.status === "failed"))
  ) {
    return <DocumentReader key={id + fragment} data={payload} fragment={fragment} refresh={refresh} />;
  }

  return (
    <div className="page-wrap flex flex-col gap-6">
      <Button asChild variant="link" className="h-auto w-fit px-0">
        <Link href="/documents">Все документы</Link>
      </Button>
      {error && <ResourceError message={error} retry={refresh} />}
      {!payload && !error && (
        <div role="status">
          <span className="sr-only">Открываю документ</span>
          <Skeleton className="h-40" />
        </div>
      )}
      {payload && (
        <header className="space-y-3">
          <h1 className="text-2xl tracking-tight wrap-anywhere sm:text-4xl">{payload.document.title}</h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <DocumentStatus row={payload.document} />
            {fileInfo(payload.document.mime, payload.document.pageCount)}
          </div>
          <DocumentProgress row={payload.document} refresh={refresh} />
        </header>
      )}
      {ready && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Фрагментов пока нет</EmptyTitle>
            <EmptyDescription>
              {fragment.startsWith("chunk-")
                ? "Фрагмент по ссылке больше недоступен."
                : "В документе нет доступного текста."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}
