"use client";

import Link from "next/link";
import {
  documentKind,
  documentStatusText,
  documentStatusVariant,
  useDocumentQuery,
} from "@/entities/document";
import { formatBytes, formatWhen } from "@/shared/config/limits";
import { routes } from "@/shared/config/routes";
import { setDocumentScope } from "@/features/select-model";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/shared/ui/empty";

export function DocumentDetailPage({ id }: { id: string }) {
  const documentQuery = useDocumentQuery(id);
  const payload = documentQuery.data;
  const missing = payload === null;
  const error =
    documentQuery.error instanceof Error
      ? documentQuery.error.message
      : documentQuery.error
        ? "Не удалось открыть документ"
        : null;

  if (missing) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Документ не найден</EmptyTitle>
            <EmptyDescription>Возможно, он удалён.</EmptyDescription>
          </EmptyHeader>
          <Button asChild>
            <Link href={routes.documents}>К документам</Link>
          </Button>
        </Empty>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Не удалось открыть документ</EmptyTitle>
            <EmptyDescription>{error}</EmptyDescription>
          </EmptyHeader>
          <Button type="button" variant="outline" onClick={() => void documentQuery.refetch()}>
            Повторить
          </Button>
        </Empty>
      </div>
    );
  }

  if (!payload)
    return <div className="m-8 h-40 animate-pulse rounded-xl bg-muted" aria-label="Загружаю документ" />;
  const document = payload.document;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 md:px-8">
        <p className="text-sm text-muted-foreground">
          <Link href={routes.documents} className="hover:underline">
            Документы
          </Link>
          <span> / </span>
          <span className="text-foreground">{document.title}</span>
        </p>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl leading-8 font-semibold tracking-[-0.015em]">{document.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {documentKind(document.title, document.mime)} · {formatBytes(document.sizeBytes)} ·{" "}
              {formatWhen(document.createdAt)}
              {document.demo ? " · демо" : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={documentStatusVariant(document.status)}>
              {documentStatusText(document.status)}
            </Badge>
            <Button asChild>
              <Link href={routes.chat} onClick={() => setDocumentScope(document.id)}>
                Спросить по документу
              </Link>
            </Button>
          </div>
        </div>
        {document.error ? <p className="text-sm text-destructive">{document.error}</p> : null}
        <ol className="divide-y divide-border rounded-xl border border-border">
          {payload.chunks.map((chunk) => (
            <li
              key={chunk.id}
              id={`chunk-${chunk.id}`}
              className="grid gap-3 px-4 py-4 md:grid-cols-[88px_minmax(0,1fr)]"
            >
              <p className="font-mono text-xs text-muted-foreground">
                #{chunk.idx + 1}
                <br />
                {chunk.page ? `стр. ${chunk.page}` : "без страницы"}
              </p>
              <div>
                {chunk.heading ? <p className="mb-1 text-sm font-medium">{chunk.heading}</p> : null}
                <p className="text-sm leading-6 whitespace-pre-wrap">{chunk.content}</p>
              </div>
            </li>
          ))}
        </ol>
        {payload.chunks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Фрагментов пока нет: документ ещё обрабатывается или в нём не нашлось текста.
          </p>
        ) : null}
      </div>
    </div>
  );
}
