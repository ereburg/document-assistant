"use client";

import { Header } from "@/shared/ui/workspace";
import { DialogSurface } from "@/shared/ui/dialog";
import { Action, Button } from "@/shared/ui/button";
import { BackIcon, CloseIcon, CollapseIcon, ExpandIcon, SearchIcon } from "@/shared/ui/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DeleteDocument } from "@/features/document-controls/ui/delete-document";
import { DocumentActions } from "@/features/document-controls/ui/document-actions";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FileText, ListTree, MessageSquare } from "lucide-react";
import {
  documentLabel,
  matchRange,
  paginate,
  readCitation,
  pageHighlight,
  type ReaderData,
  fileInfo,
  formatSize,
} from "@/entities/document";

import { Input } from "@/shared/ui/input";
import { ReaderTools } from "@/features/read-pdf/ui/reader-tools";
import { PdfPage, usePageView } from "@/features/read-pdf/ui/pdf-page";
import { DocumentProgress, DocumentStatus } from "@/features/document-controls/ui/document-status";

function Highlight({ text, query }: { text: string; query: string }) {
  const match = matchRange(text, query);
  return match ? (
    <>
      {text.slice(0, match[0])}
      <mark>{text.slice(...match)}</mark>
      {text.slice(match[1])}
    </>
  ) : (
    text
  );
}

export function DocumentReader({
  data,
  fragment,
  refresh,
}: {
  data: ReaderData;
  fragment: string;
  refresh: () => void;
}) {
  const { document: file, chunks } = data;
  const { pages, count, numbered, outline, positions } = useMemo(() => paginate(data), [data]);
  const { linked, excerpt } = readCitation(chunks, fragment);
  const [cursor, setCursor] = useState<{ number: number; id?: string }>();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(false);
  const [hit, setHit] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [full, setFull] = useState(false);
  const view = usePageView(full, setFull);
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const hits = useMemo(
    () => (query.trim() ? chunks.filter((c) => matchRange(c.content, query)) : []),
    [chunks, query],
  );
  const result = hits[hit];
  const target = result ?? (cursor ? undefined : linked);
  const position = target ? (positions.get(target.id) ?? 1) : (cursor?.number ?? 1);
  const selected = target?.id ?? cursor?.id;
  const focus =
    result ??
    (linked && position === positions.get(linked.id) ? linked : undefined) ??
    chunks.find((c) => c.id === cursor?.id);
  const focusPage = focus && positions.get(focus.id);
  const range = result ? matchRange(result.content, query) : focus && focus === linked ? excerpt : undefined;
  const visible = pages.get(position) ?? [];
  const currentHeading = visible.find((chunk) => chunk.id === selected)?.heading;
  const activeSection =
    outline.find((o) => o.id === selected) ??
    outline.find((o) => o.number === position && o.label === currentHeading) ??
    outline.find((o) => o.number === position);

  useLayoutEffect(() => {
    const container = scroll.current;
    if (!container) return;
    container.scrollTop = 0;
    const element = container.querySelector<HTMLElement>('[aria-current="location"]');
    if (!element) return;
    if (!search) element.focus({ preventScroll: true });
    const anchor = element.querySelector("mark") ?? element;
    if (anchor.getBoundingClientRect().bottom > container.getBoundingClientRect().bottom) {
      anchor.scrollIntoView({ block: "center" });
    }
  }, [position, selected, search, query]);

  function go(number: number, id?: string) {
    setDrawer(false);
    setSearch(false);
    setQuery("");
    setHit(0);
    setCursor({ number, id });
  }
  const contents = (
    <nav aria-label="Содержание">
      <h2 className="mb-4 flex items-center gap-3">
        <ListTree size={18} />
        Содержание
      </h2>
      {outline.map((o) => (
        <Action
          key={o.id}
          aria-current={activeSection?.id === o.id ? "true" : undefined}
          onClick={() => go(o.number, o.id)}
        >
          <span className="min-w-0 wrap-anywhere">{o.label}</span>
          {o.number}
        </Action>
      ))}
      <div className="mt-6 border-t border-border pt-5 text-[13px] text-muted-foreground">
        {fileInfo(file.mime, file.pageCount)}
        {file.sizeBytes !== undefined && " · " + formatSize(file.sizeBytes)}
        <div>
          <DocumentStatus row={file} />
        </div>
      </div>
    </nav>
  );
  const ask = (
    <Button asChild className="bright">
      <Link
        href={
          "/chat?document=" +
          encodeURIComponent(file.id) +
          (file.demo ? "&space=examples" : "&space=personal")
        }
      >
        <MessageSquare />
        Спросить по файлу
      </Link>
    </Button>
  );
  return (
    <div
      className="reading"
      data-full={full}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || drawer) return;
        if (search) {
          setSearch(false);
          setQuery("");
          setHit(0);
        } else setFull(false);
      }}
    >
      <Header className="chat-bar bg-background">
        <Button asChild variant="ghost" aria-label="Все документы">
          <Link href="/documents">
            <BackIcon />
            <span className="hidden md:inline">Документы</span>
          </Link>
        </Button>
        <ChevronRight className="hidden shrink-0 text-muted-foreground md:block" size={14} />
        <h1 className="min-w-0 flex-1 truncate text-sm" title={file.title}>
          {documentLabel(file.title, file.demo)}
        </h1>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Поиск в документе"
          aria-expanded={search}
          onClick={() => {
            setSearch(!search);
            setQuery("");
            setHit(0);
          }}
        >
          <SearchIcon />
        </Button>
        <DocumentActions row={file} remove={() => setDeleting(true)} />
        {file.status === "ready" && <div className="hidden md:block">{ask}</div>}
      </Header>
      {file.status === "failed" && (
        <div className="p-3">
          <DocumentProgress row={file} refresh={refresh} />
        </div>
      )}
      {search && (
        <div className="flex items-center justify-center gap-1 bg-background p-2 text-sm">
          <Input
            autoFocus
            type="search"
            className="max-w-sm"
            aria-label="Найти текст"
            placeholder="Найти текст"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHit(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && hits.length) setHit((hit + 1) % hits.length);
            }}
          />
          <span role="status" className="shrink-0">
            {query.trim() && (hits.length ? hit + 1 + " / " + hits.length : "Не найдено")}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Назад по результатам"
            disabled={!hits.length}
            onClick={() => setHit((hit + hits.length - 1) % hits.length)}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Следующий результат"
            disabled={!hits.length}
            onClick={() => setHit((hit + 1) % hits.length)}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
      {fragment.startsWith("chunk-") && !linked && (
        <p role="status" className="p-3 text-center">
          Фрагмент по ссылке больше недоступен.
        </p>
      )}
      <div className="flex min-h-0 flex-1">
        {!full && <div className="outline-pane hidden md:block">{contents}</div>}
        <div className="flex min-w-0 flex-1 flex-col">
          <ReaderTools
            surface="document"
            position={position}
            count={count}
            numbered={numbered}
            original={file.originalPdf}
            zoom={zoom}
            onZoom={setZoom}
            onGo={go}
            onJump={() => setDrawer(true)}
          >
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={full ? "Свернуть документ" : "Развернуть документ"}
              onClick={() => setFull(!full)}
            >
              {full ? <CollapseIcon /> : <ExpandIcon />}
            </Button>
          </ReaderTools>
          <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-5 sm:px-7" ref={scroll}>
            <PdfPage
              view={view}
              scanned={data.ocrPages?.includes(position)}
              enabled={file.originalPdf}
              id={file.id}
              number={position}
              zoom={zoom}
              {...pageHighlight(position, focusPage, focus?.content, range)}
            >
              <article className="reader-sheet" style={{ fontSize: zoom + "%" }}>
                <div className="reader-title">
                  <FileText size={18} />
                  {documentLabel(file.title, file.demo)}
                </div>
                {!visible.length && <p>На этой странице нет извлечённого текста.</p>}
                <ol>
                  {visible.map((c, index) => {
                    const heading = c.heading && c.heading !== visible[index - 1]?.heading;
                    const body =
                      c.heading && c.content.startsWith(c.heading + "\n")
                        ? c.content.slice(c.heading.length).trimStart()
                        : c.content;
                    return (
                      <li
                        key={c.id}
                        tabIndex={-1}
                        id={"chunk-" + c.id}
                        aria-current={selected === c.id ? "location" : undefined}
                      >
                        {heading && (
                          <h2>
                            <Highlight text={c.heading!} query={query} />
                          </h2>
                        )}
                        <p>
                          {linked === c && !result ? (
                            <mark>{body}</mark>
                          ) : (
                            <Highlight text={body} query={query} />
                          )}
                        </p>
                      </li>
                    );
                  })}
                </ol>
                <footer>
                  {documentLabel(file.title, file.demo)}
                  <span>{String(position).padStart(2, "0")}</span>
                </footer>
              </article>
            </PdfPage>
          </div>
        </div>
      </div>
      <footer className="flex items-center justify-between border-t border-border bg-background px-3 pt-2.5 pb-[max(.625rem,env(safe-area-inset-bottom))] md:hidden">
        <Button variant="ghost" onClick={() => setDrawer(true)}>
          <ListTree />
          Разделы
        </Button>
        {file.status === "ready" && ask}
      </footer>
      {deleting && (
        <DeleteDocument
          row={file}
          cancel={() => setDeleting(false)}
          removed={() => router.replace("/documents")}
        />
      )}
      <DialogSurface
        open={drawer}
        placement="custom"
        onRequestClose={() => setDrawer(false)}
        aria-label="Разделы"
        className="outline-pane fixed inset-x-0 bottom-0 mx-auto mt-auto w-full max-w-none rounded-t-2xl text-foreground"
      >
        <Button
          variant="ghost"
          size="icon"
          className="float-right"
          aria-label="Закрыть разделы"
          onClick={() => setDrawer(false)}
        >
          <CloseIcon />
        </Button>
        {file.originalPdf && (
          <form
            className="mb-4 flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              go(Number(new FormData(event.currentTarget).get("page")));
            }}
          >
            <Input
              key={position}
              name="page"
              type="number"
              aria-label="Номер страницы"
              defaultValue={position}
              min={1}
              max={count}
              required
            />
            <Button type="submit" variant="secondary">
              Перейти
            </Button>
          </form>
        )}
        {contents}
      </DialogSurface>
    </div>
  );
}
