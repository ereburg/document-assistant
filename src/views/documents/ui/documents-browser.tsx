"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Search, ListFilter, Files, Upload, ArrowDown, ArrowUp } from "lucide-react";
import type { z } from "zod";
import { useUploadDocument, UploadBusy } from "@/features/upload-document";
import {
  documentLabel,
  documentList,
  fileInfo,
  formatSize,
  pending,
  documentKeys,
} from "@/entities/document";
import { InputGroup, InputGroupInput, InputGroupAddon } from "@/shared/ui/context/input-group";
import { Button } from "@/shared/ui/context/button";
import { Skeleton } from "@/shared/ui/context/skeleton";
import { Spinner } from "@/shared/ui/context/spinner";
import { DocumentActions } from "@/features/document-controls/ui/document-actions";
import { DeleteDocument } from "@/features/document-controls/ui/delete-document";
import { DocumentProgress, DocumentStatus } from "@/features/document-controls/ui/document-status";
import { ResourceError } from "@/shared/ui/context/resource-error";
import { useResource } from "@/shared/lib/use-resource";

type List = z.infer<typeof documentList>;
const indexing = (data: List) => data.documents.some(pending);

export function DocumentsBrowser() {
  const { data, error, refresh } = useResource(
    documentKeys.list,
    documentList,
    "Не удалось загрузить список документов",
    indexing,
  );
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("");
  const [status, setStatus] = useState("");
  const [oldest, setOldest] = useState(false);
  const [filters, setFilters] = useState(false);
  const filtered = data?.documents
    .filter(
      (row) =>
        [row.title, documentLabel(row.title, row.demo)].some((name) =>
          name.toLowerCase().includes(query.trim().toLowerCase()),
        ) &&
        (!format || fileInfo(row.mime) === format) &&
        (!status || (status === "pending" ? pending(row) : row.status === status)),
    )
    .sort((a, b) => (Date.parse(a.createdAt) - Date.parse(b.createdAt)) * (oldest ? 1 : -1));
  const order = (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => setOldest(!oldest)}
      aria-label={oldest ? "Сначала новые" : "Сначала старые"}
    >
      Добавлен {oldest ? <ArrowUp /> : <ArrowDown />}
    </Button>
  );
  const [deleting, setDeleting] = useState<List["documents"][number] | null>(null);
  const { busy: uploading, uploadFile } = useUploadDocument();
  const [uploadError, setUploadError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const limit = formatSize(data?.maxBytes ?? 10485760);

  async function upload(file?: File) {
    if (!file || uploading) return;
    setUploadError("");
    setNotice("");
    if (!file.size || (data && file.size > data.maxBytes)) {
      setUploadError(`Выберите непустой файл размером до ${limit}.`);
      return;
    }
    try {
      const response = await uploadFile(file);
      if (!response) return;
      setQuery("");
      setStatus("");
      setFormat("");
      setOldest(false);
      setNotice(`Файл «${file.name}» принят в обработку`);
      refresh();
    } catch {
      setUploadError("Не удалось подтвердить загрузку. Проверьте список документов перед повтором.");
      refresh();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1>Документы</h1>
        <input
          ref={fileInput}
          hidden
          type="file"
          accept=".pdf,.docx,.md,.markdown,application/pdf,text/markdown"
          onChange={(event) => {
            void upload(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <Button
          className="bright"
          aria-label={uploading ? "Загрузка файла" : "Загрузить файл"}
          disabled={uploading}
          ref={uploadButton}
          size="lg"
          aria-describedby="upload-formats"
          aria-disabled={uploading}
          onClick={() => {
            if (!uploading) fileInput.current?.click();
          }}
        >
          {uploading ? <Spinner /> : <Upload />}
          {uploading ? "Загружаю…" : "Загрузить"}
        </Button>
      </header>
      <UploadBusy showProgress />
      <span role="status" className="sr-only">
        {notice}
      </span>
      {uploadError && <ResourceError message={uploadError} retry={() => fileInput.current?.click()} />}
      {error && <ResourceError message={error} retry={refresh} />}
      {!data && !error && (
        <div role="status" className="space-y-3">
          <span className="sr-only">Загружаю список документов</span>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}
      {data &&
        (data.documents.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-6 py-14 text-center">
            <Files aria-hidden="true" className="size-10 text-primary" strokeWidth={1.5} />
            <h2 className="text-xl">Пока нет документов</h2>
            <p className="max-w-sm text-sm leading-6 text-muted-foreground">
              Загрузите файл. Когда появится статус «Готов», можно будет задать вопрос в чате.
            </p>
          </div>
        ) : (
          <section className="flex flex-col gap-4">
            <div className="file-tools flex items-center justify-between gap-3">
              <InputGroup className="min-w-0">
                <InputGroupInput
                  type="search"
                  aria-label="Поиск по файлам"
                  placeholder="Найти документ"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
              </InputGroup>
              <Button variant="outline" aria-expanded={filters} onClick={() => setFilters(!filters)}>
                <ListFilter /> Фильтры {(status || format) && "· " + [status, format].filter(Boolean).length}
              </Button>
            </div>
            {filters && (
              <div className="filters flex flex-wrap items-center gap-3 text-sm">
                <select aria-label="Формат" value={format} onChange={(e) => setFormat(e.target.value)}>
                  <option value="">Все форматы</option>
                  <option>PDF</option>
                  <option>DOCX</option>
                  <option>Markdown</option>
                </select>
                <select aria-label="Статус" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">Все статусы</option>
                  <option value="ready">Готов</option>
                  <option value="pending">Обработка</option>
                  <option value="failed">Ошибка</option>
                </select>
                <div className="md:hidden">{order}</div>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setFormat("");
                    setStatus("");
                    setOldest(false);
                  }}
                >
                  Сбросить
                </Button>
              </div>
            )}
            {!filtered?.length && (
              <p role="status" className="py-8 text-center text-sm text-muted-foreground">
                Файлы не найдены
              </p>
            )}
            <div>
              <div className="file-row file-heading">
                <span>Название</span>
                <span>Статус</span>
                <div>{order}</div>
              </div>
              <ul aria-label="Список документов">
                {filtered?.map((row) => {
                  const ext = fileInfo(row.mime).replace("Markdown", "MD");
                  return (
                    <li key={row.id} className="file-item">
                      <div className="file-row">
                        <div className="flex min-w-0 items-center gap-3 md:gap-4">
                          <span className="file-badge" data-format={ext} aria-hidden>
                            {ext}
                          </span>
                          <div className="min-w-0">
                            <Link
                              href={`/documents/${row.id}`}
                              title={row.title}
                              className="block truncate font-semibold hover:underline focus-visible:whitespace-normal focus-visible:wrap-anywhere"
                            >
                              {documentLabel(row.title, row.demo)}
                            </Link>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {row.demo && <span className="block truncate">{row.title}</span>}
                              {fileInfo(row.mime, row.pageCount)} · {formatSize(row.sizeBytes)}
                              {row.demo && " · Демо"}
                            </p>
                          </div>
                        </div>
                        <DocumentStatus row={row} />
                        <time
                          className="hidden text-sm text-muted-foreground md:block"
                          dateTime={row.createdAt}
                        >
                          {new Date(row.createdAt).toLocaleDateString("ru-RU", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </time>
                        <DocumentActions row={row} remove={() => setDeleting(row)} />
                      </div>
                      <DocumentProgress row={row} refresh={refresh} />
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        ))}
      <div className="flex flex-wrap justify-between gap-2 text-[13px] text-muted-foreground">
        <span>Файлов · {filtered?.length ?? 0}</span>
        <span id="upload-formats">PDF, DOCX, MD · до {limit}</span>
      </div>
      {deleting && (
        <DeleteDocument
          row={deleting}
          cancel={() => setDeleting(null)}
          removed={() => {
            setNotice(`Документ «${deleting.title}» удалён`);
            setDeleting(null);
            uploadButton.current?.focus();
            refresh();
          }}
        />
      )}
    </div>
  );
}
