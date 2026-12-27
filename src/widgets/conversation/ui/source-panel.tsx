import { useMemo, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, ChevronDown, ChevronUp, Maximize2, Minimize2, FileText, X } from "lucide-react";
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
import { PdfPage } from "@/features/read-pdf/ui/pdf-page";
import { Button } from "@/shared/ui/button";
import type { CitationSource } from "@/entities/chat-message";
import { matchingPassage } from "@/entities/chat-message";

export type Selection = {
  source: CitationSource;
  messageId: string;
  trigger: HTMLButtonElement;
  claim: string;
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
  const [expanded, setExpanded] = useState(false);
  const [full, setFull] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [cursor, setCursor] = useState<number>();
  const { data, error, refresh } = useResource(
    documentKeys.detail(source.documentId),
    documentDetail,
    "Не удалось получить весь документ",
  );
  const layout = useMemo(() => (data ? paginate(data) : undefined), [data]);
  const pdf = layout?.numbered ?? source.page != null;
  const anchor = layout?.positions.get(source.chunkId) ?? source.page ?? 1;
  const position = cursor ?? anchor;
  const visible = layout?.pages.get(position) ?? [];
  const reader = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const handleY = useRef(0);

  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    dismiss.current?.focus({ preventScroll: true });
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]"))
        close();
    }
    if (docked && !full) window.addEventListener("keydown", escape);
    return () => {
      modal?.close();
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
      {!docked && (
        <button
          type="button"
          className="mx-auto flex h-7 w-32 touch-none items-center justify-center sm:hidden"
          aria-label={expanded ? "Свернуть источник" : "Развернуть источник"}
          aria-expanded={expanded}
          onClick={(event) => {
            if (!event.detail) setExpanded(!expanded);
          }}
          onPointerDown={(event) => {
            handleY.current = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={(event) => {
            const delta = event.clientY - handleY.current;
            if (delta > 60 && !expanded) close();
            else setExpanded(Math.abs(delta) < 20 ? !expanded : delta < 0);
          }}
        >
          <span className="h-1 w-12 rounded-full bg-muted-foreground/50" />
          {expanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
      )}
      <header className="chat-bar bg-background">
        <FileText size={18} className="shrink-0" />
        <h2 id="source-title" className="sr-only">
          Источник [{source.n}]
        </h2>
        <strong className="min-w-0 flex-1 truncate" title={source.documentTitle}>
          {documentLabel(source.documentTitle, source.demo)}
          {data?.ocrPages?.includes(position) && (
            <span className="block text-xs font-medium text-muted-foreground">
              Скан PDF · Текст распознан
            </span>
          )}
        </strong>
        <Button
          size="icon"
          variant="ghost"
          className="hidden sm:inline-flex"
          aria-label={full ? "Уменьшить документ" : "Развернуть документ"}
          onClick={() => setFull(!full)}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </Button>
        <Button ref={dismiss} variant="ghost" size="icon" aria-label="Закрыть источник" onClick={close}>
          <X />
        </Button>
      </header>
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
          <button className="mb-3 text-sm text-destructive" onClick={refresh}>
            {error} · Повторить
          </button>
        )}
        {original && source.flagged && (
          <p className="text-sm text-destructive">Фрагмент помечен при индексации</p>
        )}
        <PdfPage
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
            {source.flagged && <p className="text-sm text-destructive">Фрагмент помечен при индексации</p>}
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
      <footer className="flex items-center justify-center gap-2 border-t border-border bg-background p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {position !== anchor && (
          <Button variant="secondary" size="sm" onClick={() => setCursor(undefined)}>
            К цитате
          </Button>
        )}
        <Button asChild variant="ghost" size="sm">
          <a
            href={`/documents/${encodeURIComponent(source.documentId)}#${citationFragment(source.chunkId, range)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Открыть в документе <ArrowUpRight />
            <span className="sr-only">в новой вкладке</span>
          </a>
        </Button>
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
    <dialog
      ref={dialog}
      aria-labelledby="source-title"
      onCancel={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      className={`source-panel fixed inset-0 mt-auto ml-auto w-full max-w-none rounded-t-2xl bg-muted text-foreground sm:h-dvh sm:max-h-dvh sm:rounded-none ${full ? "sm:w-[min(100vw,50rem)]" : "sm:w-[28rem]"} ${expanded ? "h-[94dvh]" : "h-[82dvh]"}`}
    >
      {content}
    </dialog>
  );
}
