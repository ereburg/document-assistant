"use client";

import { NativeSelect } from "@/shared/ui/input";
import { SearchIcon } from "@/shared/ui/icons";
import Link from "next/link";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { ListFilter, Files, Upload, ArrowDown, ArrowUp } from "lucide-react";
import type { z } from "zod";
import { useUploadDocument, UploadBusy, UploadReport } from "@/features/upload-document";
import {
  LibrarySwitch,
  useLibrarySpace,
  rememberLibrarySpace,
  type LibrarySpace,
  documentLabel,
  documentList,
  fileInfo,
  formatSize,
  pending,
  documentKeys,
} from "@/entities/document";
import { InputGroup, InputGroupInput, InputGroupAddon } from "@/shared/ui/context/input-group";
import { Button } from "@/shared/ui/button";
import { FileCard, FileList } from "@/shared/ui/files";
import { EmptyState, Badge, tabPanel } from "@/shared/ui/states";
import { DocumentSkeleton } from "@/shared/ui/context/skeleton";
import { Spinner } from "@/shared/ui/spinner";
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
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("");
  const [status, setStatus] = useState("");
  const [oldest, setOldest] = useState(false);
  const [filters, setFilters] = useState(false);
  const panelId = useId();
  const space = useLibrarySpace();
  const examples = space === "examples";
  function changeSpace(next: LibrarySpace) {
    rememberLibrarySpace(next);
    if (next !== space) sessionStorage.removeItem("da-active-conversation");
    setQuery("");
    setFormat("");
    setStatus("");
    setFilters(false);
    setOldest(false);
    setNotice("");
  }
  const visible = data?.documents.filter((row) => row.demo === examples);
  const filtered = visible
    ?.filter(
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
      aria-label={oldest ? "Добавлен · Сначала новые" : "Добавлен · Сначала старые"}
    >
      Добавлен {oldest ? <ArrowUp /> : <ArrowDown />}
    </Button>
  );
  const [deleting, setDeleting] = useState<List["documents"][number] | null>(null);
  const uploader = useUploadDocument({
    maxBytes: data?.maxBytes,
    onAccepted: () => changeSpace("personal"),
    onComplete: () => requestAnimationFrame(() => uploadButton.current?.focus({ preventScroll: true })),
  });
  const uploading = uploader.busy;
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const focusUpload = useRef(false);
  useLayoutEffect(() => {
    // The trigger disappears after deletion. Wait for the native dialog to release focus.
    if (!deleting && focusUpload.current) {
      focusUpload.current = false;
      uploadButton.current?.focus();
    }
  }, [deleting]);
  const limit = formatSize(data?.maxBytes ?? 10485760);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1>Документы</h1>
        <input
          ref={fileInput}
          hidden
          type="file"
          multiple
          accept=".pdf,.docx,.md,.markdown,application/pdf,text/markdown"
          onChange={(event) => {
            setNotice("");
            void uploader.uploadFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <Button
          className="bright"
          aria-label={uploading ? "Загрузка файла" : "Загрузить файл"}
          busy={uploading}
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
      <LibrarySwitch
        space={space}
        change={(next) => {
          uploader.dismiss();
          changeSpace(next);
        }}
        panelId={panelId}
        disabled={uploading}
      />
      <div {...tabPanel(panelId, space)} className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground" role="status">
          {examples
            ? "Поиск только по примерам. Загруженные файлы попадут в «Мои документы»."
            : "Поиск только по вашим файлам. Примеры хранятся отдельно."}
        </p>
        <UploadBusy showProgress />
        <span role="status" className="sr-only">
          {notice}
        </span>
        <UploadReport uploader={uploader} />
        {error && <ResourceError message={error} retry={refresh} />}
        {!data && !error && (
          <div role="status" className="space-y-3">
            <span className="sr-only">Загружаю список документов</span>
            {[0, 1, 2].map((i) => (
              <DocumentSkeleton key={i} />
            ))}
          </div>
        )}
        {data &&
          (!visible?.length ? (
            <EmptyState
              icon={<Files />}
              heading={<h2>{examples ? "Нет доступных примеров" : "Пока нет документов"}</h2>}
              description={
                examples
                  ? "Вернитесь в «Мои документы», чтобы добавить свой файл."
                  : "Загрузите файл. Когда появится статус «Готов», можно будет задать вопрос в чате."
              }
            />
          ) : (
            <section className="document-library flex flex-col gap-4">
              <div className="file-tools flex items-center justify-between gap-3">
                <InputGroup className="min-w-0">
                  <InputGroupInput
                    type="search"
                    ref={searchInput}
                    aria-label="Поиск по файлам"
                    placeholder="Поиск файлов"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  <InputGroupAddon>
                    <SearchIcon />
                  </InputGroupAddon>
                </InputGroup>
                <Button variant="outline" aria-expanded={filters} onClick={() => setFilters(!filters)}>
                  <ListFilter /> Фильтры{" "}
                  {(status || format) && "· " + [status, format].filter(Boolean).length}
                </Button>
              </div>
              {filters && (
                <div className="filters flex flex-wrap items-center gap-3 text-sm">
                  <NativeSelect
                    aria-label="Формат"
                    value={format}
                    onChange={(e) => setFormat(e.target.value)}
                  >
                    <option value="">Все форматы</option>
                    <option>PDF</option>
                    <option>DOCX</option>
                    <option>Markdown</option>
                  </NativeSelect>
                  <NativeSelect
                    aria-label="Статус"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="">Все статусы</option>
                    <option value="ready">Готов</option>
                    <option value="pending">Обработка</option>
                    <option value="failed">Ошибка</option>
                  </NativeSelect>
                  <div className="compact-order">{order}</div>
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
                <EmptyState
                  icon={<SearchIcon />}
                  heading={<span role="status">Файлы не найдены</span>}
                  description="Измените запрос или сбросьте фильтры."
                >
                  <Button
                    variant="outline"
                    onClick={() => {
                      setFormat("");
                      setStatus("");
                      setQuery("");
                      searchInput.current?.focus();
                    }}
                  >
                    Сбросить поиск и фильтры
                  </Button>
                </EmptyState>
              )}
              {!!filtered?.length && (
                <FileList
                  label="Список документов"
                  headings={{ name: "Название", status: "Статус", date: order }}
                >
                  {filtered.map((row) => (
                    <DocumentCard key={row.id} row={row} refresh={refresh} remove={() => setDeleting(row)} />
                  ))}
                </FileList>
              )}
            </section>
          ))}
        <div className="flex flex-wrap justify-between gap-2 text-[13px] text-muted-foreground">
          <span>Файлов · {filtered?.length ?? 0}</span>
          <span id="upload-formats">PDF, DOCX, MD · до {limit}</span>
        </div>
      </div>
      {deleting && (
        <DeleteDocument
          row={deleting}
          cancel={() => setDeleting(null)}
          removed={() => {
            setNotice(`Документ «${deleting.title}» удалён`);
            focusUpload.current = true;
            setDeleting(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

export function DocumentCard({
  row,
  refresh,
  remove,
}: {
  row: List["documents"][number];
  refresh: () => void;
  remove: () => void;
}) {
  const name = documentLabel(row.title, row.demo);
  const format = fileInfo(row.mime);
  return (
    <FileCard
      className="file-item"
      format={format === "Markdown" ? "MD" : format}
      opener={
        <Link href={`/documents/${row.id}`} title={row.title}>
          {name}
        </Link>
      }
      meta={
        <>
          {row.demo && name !== row.title && <span className="block w-full truncate">{row.title}</span>}
          {row.demo && <Badge>Пример</Badge>}
          <span>
            {format === "PDF" && !!row.pageCount && `${row.pageCount} стр. · `}
            {formatSize(row.sizeBytes)}
          </span>
        </>
      }
      status={<DocumentStatus row={row} />}
      date={
        <time dateTime={row.createdAt}>
          {new Date(row.createdAt).toLocaleDateString("ru-RU", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </time>
      }
      actions={<DocumentActions row={row} remove={remove} />}
      detail={<DocumentProgress row={row} refresh={refresh} />}
    />
  );
}
