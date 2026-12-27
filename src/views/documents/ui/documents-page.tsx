"use client";

import { MoreHorizontal, Search, Upload } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  documentKind,
  documentStatusText,
  documentStatusVariant,
  isProcessingStatus,
  useDocumentsQuery,
} from "@/entities/document";
import type { DocumentDto } from "@/entities/document/model/types";
import { DeleteDocumentDialog, useDeleteDocument, useRetryDocument } from "@/features/delete-document";
import { UploadBusy, useUploadDocument } from "@/features/upload-document";
import { Spinner } from "@/shared/ui/spinner";
import { formatBytes, formatWhen } from "@/shared/config/limits";
import { routes } from "@/shared/config/routes";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/empty";
import { Input } from "@/shared/ui/input";
import { Progress } from "@/shared/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

const filters = [
  { id: "all", label: "Все" },
  { id: "ready", label: "Готовы" },
  { id: "processing", label: "В обработке" },
  { id: "failed", label: "Ошибки" },
] as const;

export function DocumentsPage() {
  const documentsQuery = useDocumentsQuery();
  const upload = useUploadDocument();
  const remove = useDeleteDocument();
  const retry = useRetryDocument();
  const rows = documentsQuery.data ?? null;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]["id"]>("all");
  const [pendingDelete, setPendingDelete] = useState<DocumentDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const error =
    actionError ??
    (documentsQuery.error instanceof Error
      ? documentsQuery.error.message
      : documentsQuery.error
        ? "Не удалось загрузить список документов"
        : null);

  async function send(file: File) {
    if (upload.busy) return;
    setActionError(null);
    try {
      await upload.uploadFile(file);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Не удалось загрузить файл");
    }
  }

  const visible = useMemo(() => {
    return (rows ?? []).filter((row) => {
      if (query && !row.title.toLowerCase().includes(query.toLowerCase())) return false;
      if (filter === "ready") return row.status === "ready";
      if (filter === "failed") return row.status === "failed";
      if (filter === "processing") return isProcessingStatus(row.status);
      return true;
    });
  }, [rows, query, filter]);

  const counts = {
    all: rows?.length ?? 0,
    ready: rows?.filter((row) => row.status === "ready").length ?? 0,
    processing: rows?.filter((row) => isProcessingStatus(row.status)).length ?? 0,
    failed: rows?.filter((row) => row.status === "failed").length ?? 0,
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl leading-8 font-semibold tracking-[-0.015em]">Документы</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              База знаний, по которой ассистент отвечает и ставит ссылки на фрагменты.
            </p>
          </div>
          {upload.busy ? (
            <Button type="button" disabled>
              <Spinner data-icon="inline-start" aria-hidden />
              Загрузка файла…
            </Button>
          ) : (
            <Button asChild>
              <label>
                <Upload data-icon="inline-start" />
                Загрузить файл
                <input
                  className="sr-only"
                  type="file"
                  accept=".pdf,.docx,.md,.markdown,application/pdf"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void send(file);
                  }}
                />
              </label>
            </Button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Metric label="Всего документов" value={counts.all} />
          <Metric label="Готовы к поиску" value={counts.ready} />
          <Metric label="В обработке" value={counts.processing} />
          <Metric label="С ошибкой" value={counts.failed} tone={counts.failed > 0 ? "danger" : undefined} />
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 ${dragging ? "border-primary bg-brand-soft" : "border-border"}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (upload.busy) return;
            const file = event.dataTransfer.files[0];
            if (file) void send(file);
          }}
        >
          {upload.busy ? (
            <UploadBusy className="w-full" showProgress />
          ) : (
            <p className="text-sm text-muted-foreground">
              Перетащите файлы сюда. PDF, DOCX или Markdown, до 10 МБ каждый.
            </p>
          )}
        </div>

        {error ? (
          <div
            className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 px-4 py-3"
            role="alert"
          >
            <p className="text-sm">{error}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void documentsQuery.refetch()}>
              Повторить
            </Button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              className={`rounded-full px-3 py-1 text-sm ${filter === item.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-accent"}`}
              onClick={() => setFilter(item.id)}
            >
              {item.label}{" "}
              {item.id === "all"
                ? counts.all
                : item.id === "ready"
                  ? counts.ready
                  : item.id === "processing"
                    ? counts.processing
                    : counts.failed}
            </button>
          ))}
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск по названию"
              className="pl-8"
              aria-label="Поиск по названию"
            />
          </div>
        </div>

        {!rows ? (
          error ? null : (
            <div className="h-40 animate-pulse rounded-xl bg-muted" aria-label="Загружаю документы" />
          )
        ) : rows.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Upload />
              </EmptyMedia>
              <EmptyTitle>Здесь будут ваши документы</EmptyTitle>
              <EmptyDescription>
                Загрузите правила, тариф или заметку. Демо-корпус клиники «Северная» уже в поиске, если база
                успела проиндексироваться.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {upload.busy ? (
                <Button type="button" disabled>
                  <Spinner data-icon="inline-start" aria-hidden />
                  Загрузка файла…
                </Button>
              ) : (
                <Button asChild>
                  <label>
                    Выбрать файл
                    <input
                      className="sr-only"
                      type="file"
                      accept=".pdf,.docx,.md,.markdown,application/pdf"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) void send(file);
                      }}
                    />
                  </label>
                </Button>
              )}
            </EmptyContent>
          </Empty>
        ) : visible.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>Ничего не нашлось</EmptyTitle>
              <EmptyDescription>Измените фильтр или запрос.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Документ</TableHead>
                    <TableHead>Статус</TableHead>
                    <TableHead>Размер</TableHead>
                    <TableHead>Стр.</TableHead>
                    <TableHead>Фрагм.</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((row) => (
                    <DocumentTableRow
                      key={row.id}
                      row={row}
                      onDelete={() => setPendingDelete(row)}
                      onRetry={() =>
                        void retry
                          .mutateAsync(row.id)
                          .catch((reason: unknown) =>
                            setActionError(reason instanceof Error ? reason.message : "Не удалось повторить"),
                          )
                      }
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="flex flex-col gap-2 md:hidden">
              {visible.map((row) => (
                <li key={row.id} className="rounded-xl border border-border p-3">
                  <Link href={routes.document(row.id)} className="font-medium">
                    {row.title}
                  </Link>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {documentKind(row.title, row.mime)} · {formatBytes(row.sizeBytes)} ·{" "}
                    {documentStatusText(row.status)}
                  </p>
                  {row.error ? <p className="mt-2 text-sm text-destructive">{row.error}</p> : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <DeleteDocumentDialog
        title={pendingDelete?.title ?? null}
        open={Boolean(pendingDelete)}
        pending={remove.isPending}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          void remove
            .mutateAsync(pendingDelete.id)
            .then(() => setPendingDelete(null))
            .catch((reason: unknown) =>
              setActionError(reason instanceof Error ? reason.message : "Не удалось удалить документ"),
            );
        }}
      />
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: number; tone?: "danger" }) {
  return (
    <div className="rounded-xl border border-border px-4 py-3">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`mt-1 font-mono text-2xl ${tone === "danger" ? "text-destructive" : ""}`}>{value}</p>
    </div>
  );
}

function DocumentTableRow({
  row,
  onDelete,
  onRetry,
}: {
  row: DocumentDto;
  onDelete: () => void;
  onRetry: () => void;
}) {
  return (
    <TableRow>
      <TableCell>
        <Link href={routes.document(row.id)} className="font-medium hover:underline">
          {row.title}
        </Link>
        <p className="text-xs text-muted-foreground">
          {documentKind(row.title, row.mime)}
          {row.demo ? " · демо" : ""} · {formatWhen(row.createdAt)}
        </p>
        {row.error ? <p className="mt-1 max-w-md text-xs text-destructive">{row.error}</p> : null}
      </TableCell>
      <TableCell>
        <Badge variant={documentStatusVariant(row.status)}>{documentStatusText(row.status)}</Badge>
        {isProcessingStatus(row.status) ? (
          <Progress value={row.status === "embedding" ? 70 : 35} className="mt-2 w-28" />
        ) : null}
      </TableCell>
      <TableCell className="font-mono text-xs">{formatBytes(row.sizeBytes)}</TableCell>
      <TableCell className="font-mono text-xs">{row.pageCount ?? "—"}</TableCell>
      <TableCell className="font-mono text-xs">{row.chunkCount || "—"}</TableCell>
      <TableCell>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Действия с ${row.title}`}>
                <MoreHorizontal />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem render={<Link href={`${routes.chat}?doc=${row.id}`} />}>
              Спросить по документу
            </DropdownMenuItem>
            {row.status === "failed" && !row.demo ? (
              <DropdownMenuItem onClick={onRetry}>Повторить</DropdownMenuItem>
            ) : null}
            {row.demo ? null : (
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                Удалить
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  );
}
