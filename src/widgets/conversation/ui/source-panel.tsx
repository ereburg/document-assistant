import { Header } from "@/shared/ui/workspace";
import { DialogSurface } from "@/shared/ui/dialog";
import { Action, Button } from "@/shared/ui/button";
import { CloseIcon, CollapseIcon, ExpandIcon } from "@/shared/ui/icons";
import { useMemo, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, FileText } from "lucide-react";
import { useResource } from "@/shared/lib/use-resource";
import {
  documentLabel,
  documentDetail,
  paginate,
  citationFragment,
  pageHighlight,
  sentenceRange,
  documentKeys,
} from "@/entities/document";
import { ReaderTools } from "@/features/read-pdf/ui/reader-tools";
import { PdfPage, usePageView } from "@/features/read-pdf/ui/pdf-page";

import type { CitationSource } from "@/entities/chat-message";
import { matchingPassage } from "@/entities/chat-message";

export type Selection = {
  source: CitationSource;
  messageId: string;
  trigger: HTMLButtonElement;
  claim: string;
  offset?: number;
};

const wide = "(min-width: 80rem)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(wide);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function SourcePanel({ selection, close }: { selection: Selection; close: () => void }) {
  const { source, claim } = selection;
  const docked = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(wide).matches,
    () => false,
  );
  const [full, setFull] = useState(false);
  const focusComparison = useRef(false);
  const view = usePageView(full, (next) => {
    focusComparison.current = next;
    setFull(next);
  });
  const [zoom, setZoom] = useState(100);
  const [cursor, setCursor] = useState<number>();
  const {
    data: detail,
    error,
    refresh,
    checked,
    unavailable,
  } = useResource(
    documentKeys.detail(source.documentId),
    documentDetail,
    "Не удалось получить весь документ",
  );
  // A cached document can have been deleted in another tab. Only open a
  // freshly verified document and its original chunk, never a namesake.
  const data = checked && !error ? detail : undefined;
  const layout = useMemo(() => (data ? paginate(data) : undefined), [data]);
  const missing =
    unavailable ||
    (!!data &&
      (data.document.id !== source.documentId ||
        data.document.status !== "ready" ||
        !layout?.positions.has(source.chunkId)));
  const pdf = layout?.numbered ?? source.page != null;
  const anchor = layout?.positions.get(source.chunkId) ?? source.page ?? 1;
  const position = cursor ?? anchor;
  const visible = layout?.pages.get(position) ?? [];
  const reader = useRef<HTMLDivElement>(null);

  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    let frame: number | undefined;
    if (full && focusComparison.current) {
      // Opening the comparison can remount the tabs inside a modal.
      frame = requestAnimationFrame(() => {
        focusComparison.current = false;
        reader.current
          ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
          ?.focus({ preventScroll: true });
      });
    } else heading.current?.focus({ preventScroll: true });
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]"))
        close();
    }
    if (docked && !full) window.addEventListener("keydown", escape);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.removeEventListener("keydown", escape);
    };
  }, [docked, full, close, selection]);

  const phrase = matchingPassage(source.content, claim);
  const index = source.content.indexOf(phrase);
  useLayoutEffect(() => {
    const container = reader.current;
    if (!container) return;
    if (container.querySelector(".pdf-frame")) return;
    container.scrollTop = 0;
    const target = container.querySelector("mark") ?? container.querySelector("blockquote");
    if (target && target.getBoundingClientRect().bottom > container.getBoundingClientRect().bottom) {
      container.scrollTop = target.getBoundingClientRect().top - container.getBoundingClientRect().top - 60;
    }
  }, [data, position, full, selection, zoom]);
  const [from, to] = sentenceRange(source.content, index, phrase.length);
  const original = data?.document.originalPdf && pdf;
  const range = original && phrase ? ([from, to] as const) : undefined;
  const citation = (
    <blockquote key={source.chunkId}>
      {phrase ? (
        <>
          {source.content.slice(0, from)}
          <span className="sentence">
            <span className="citation-pin" aria-hidden data-number={source.n} />
            {source.content.slice(from, index)}
            <mark>{phrase}</mark>
            {source.content.slice(index + phrase.length, to)}
          </span>
          {source.content.slice(to)}
        </>
      ) : (
        <mark>{source.content}</mark>
      )}
    </blockquote>
  );
  const content = (
    <div className="flex h-full flex-col">
      <Header className="chat-bar bg-background">
        <FileText size={18} className="shrink-0" />
        <h2
          id="source-title"
          ref={heading}
          tabIndex={-1}
          className="min-w-0 flex-1 truncate font-bold outline-none"
          title={source.documentTitle}
        >
          <span className="sr-only">Источник [{source.n}] </span>
          {documentLabel(source.documentTitle, source.demo)}
          {!missing && data?.ocrPages?.includes(position) && (
            <span className="block text-xs font-medium text-muted-foreground">
              Скан PDF · Текст распознан
            </span>
          )}
        </h2>
        <Button
          size="icon"
          variant="ghost"
          className="hidden sm:inline-flex"
          aria-label={full ? "Уменьшить документ" : "Развернуть документ"}
          onClick={() => {
            if (full && view.mode === "compare") view.change("original");
            setFull(!full);
          }}
        >
          {full ? <CollapseIcon /> : <ExpandIcon />}
        </Button>
        <Button variant="ghost" size="icon" aria-label="Закрыть источник" onClick={close}>
          <CloseIcon />
        </Button>
      </Header>
      {missing ? (
        <p role="status" className="m-auto max-w-md p-5 text-center text-sm text-muted-foreground">
          Источник [{source.n}] больше недоступен. Ответ сохранён в диалоге.
        </p>
      ) : (
        <>
          <ReaderTools
            surface="source"
            position={position}
            count={layout?.count}
            numbered={pdf}
            original={original}
            zoom={zoom}
            onZoom={setZoom}
            onGo={setCursor}
          />
          <div ref={reader} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-5 sm:px-6">
            {error && (
              <Action className="mb-3 text-sm text-primary" onClick={refresh}>
                {error} · Повторить
              </Action>
            )}
            {original && source.flagged && (
              <p className="text-sm text-destructive">Фрагмент помечен при индексации</p>
            )}
            <PdfPage
              view={view}
              scanned={data?.ocrPages?.includes(position)}
              enabled={original}
              id={source.documentId}
              number={position}
              zoom={zoom}
              {...pageHighlight(position, anchor, source.content, range)}
            >
              <div className="reader-sheet" style={{ fontSize: zoom / 100 + "rem" }}>
                <div className="reader-title">
                  <FileText size={17} />
                  {source.documentTitle.replace(/\.(pdf|docx|md|markdown)$/i, "")}
                </div>
                {position === anchor && source.heading && (
                  <h3 className="mt-5 text-[1.35em] font-bold">{source.heading}</h3>
                )}
                {source.flagged && (
                  <p className="text-sm text-destructive">Фрагмент помечен при индексации</p>
                )}
                {visible.map((chunk) =>
                  chunk.id === source.chunkId ? citation : <p key={chunk.id}>{chunk.content}</p>,
                )}
                {position === anchor && !visible.some((chunk) => chunk.id === source.chunkId) && citation}
                {position !== anchor && !visible.length && <p>На этой странице нет извлечённого текста.</p>}
                <footer>
                  {pdf ? "Страница" : "Фрагмент"}
                  <span>{String(position).padStart(2, "0")}</span>
                </footer>
              </div>
            </PdfPage>
          </div>
        </>
      )}
      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-border bg-background p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {(missing || error || original || !docked || full) && (
          <Button variant="ghost" size="sm" onClick={close}>
            Вернуться к ответу
          </Button>
        )}
        {!missing && position !== anchor && (
          <Button variant="secondary" size="sm" onClick={() => setCursor(undefined)}>
            К цитате
          </Button>
        )}
        {!missing && !!data && (
          <Button asChild variant="ghost" size="sm">
            <a
              href={`/documents/${encodeURIComponent(source.documentId)}#${citationFragment(source.chunkId, range)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="max-sm:sr-only">Открыть в документе</span> <ArrowUpRight />
              <span className="sr-only">в новой вкладке</span>
            </a>
          </Button>
        )}
      </footer>
    </div>
  );

  return docked && !full ? (
    <aside
      aria-labelledby="source-title"
      className="source-panel w-[min(40vw,40rem)] shrink-0 border-l border-border bg-muted"
    >
      {content}
    </aside>
  ) : (
    <DialogSurface
      open
      initialFocus={heading}
      placement="custom"
      aria-labelledby="source-title"
      onRequestClose={close}
      className={`source-panel fixed inset-0 mt-auto ml-auto h-dvh max-h-dvh w-full max-w-none rounded-none bg-muted text-foreground ${full ? "sm:w-full" : "sm:w-[28rem]"}`}
    >
      {content}
    </DialogSurface>
  );
}
