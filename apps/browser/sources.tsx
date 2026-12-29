import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, FileText, ScanLine } from "lucide-react";
import type { Citation, DocumentItem, Hit } from "./model";
import { neighbors } from "./passage";

type Match = { doc: DocumentItem; hit: Hit };
export type SourceOptions = {
  identifyExamples?: boolean;
  variant?: "compact" | "preview" | "context" | "combined";
  thumbnail?: (doc: DocumentItem, hit: Hit, signal: AbortSignal) => Promise<HTMLCanvasElement | undefined>;
};

function Thumbnail({ doc, hit, thumbnail }: Match & SourceOptions) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current!;
    if (!thumbnail || doc.file.type === "text/markdown") return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void thumbnail(doc, hit, controller.signal)
        .then((canvas) => {
          if (canvas && !controller.signal.aborted) node.append(canvas);
        })
        .catch(() => {
          // The file link remains available when a page can't be rendered.
        });
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      controller.abort();
      node.replaceChildren();
    };
  }, [doc, hit, thumbnail]);
  return (
    <span className="source-thumb" aria-hidden="true">
      <FileText />
      <span ref={ref} />
    </span>
  );
}

function SourceLink({
  doc,
  hit,
  index,
  open,
  variant,
  thumbnail,
  identifyExamples,
}: Match &
  SourceOptions & {
    index: number;
    open: (s: Match, trigger?: HTMLElement) => void;
  }) {
  const number = <span className="source-index">{index}</span>;
  const name = (
    <strong title={doc.file.name}>
      {identifyExamples && doc.prompt ? "Пример · " : ""}
      {doc.file.name}
    </strong>
  );
  const preview = variant === "preview" || variant === "combined";
  return (
    <button
      type="button"
      className={"quote source-" + variant}
      onClick={(e) => open({ doc, hit }, e.currentTarget)}
    >
      {preview ? (
        <>
          <Thumbnail doc={doc} hit={hit} thumbnail={thumbnail} />
          <span className="source-info">
            <span>
              {number}
              {name}
            </span>
            <small>
              Страница {hit.page} из {doc.pages.length}
            </small>
            <span>
              Сверить с оригиналом <ArrowRight />
            </span>
          </span>
        </>
      ) : (
        <>
          {number}
          {variant === "compact" && <FileText />}
          {name}
          <small>· стр. {hit.page}</small>
          <ArrowUpRight />
        </>
      )}
    </button>
  );
}

export function Choices({
  items,
  open,
  choose,
  identifyExamples,
}: {
  identifyExamples?: boolean;
  items: { doc: DocumentItem; citation: Citation }[];
  open: (s: Match, trigger?: HTMLElement) => void;
  choose: (choice: Citation) => void;
}) {
  const [limit, show] = useState(4);
  return (
    <div className="choice-panel">
      <div className="answer">Нашлось несколько ответов</div>
      <p>Выберите вариант или уточните вопрос. Нажмите на имя файла, чтобы сверить цитату.</p>
      <div className="choice-list">
        {items.slice(0, limit).map(({ doc, citation }, i) => (
          <div className="choice" key={i}>
            <SourceLink
              identifyExamples={identifyExamples}
              doc={doc}
              hit={citation.hit}
              index={i + 1}
              open={open}
              variant="compact"
            />
            <button type="button" className="pick" onClick={() => choose(citation)}>
              <span>{citation.hit.quote}</span>
              <strong>
                Выбрать
                <ArrowRight />
              </strong>
            </button>
          </div>
        ))}
      </div>
      {items.length > limit && (
        <button className="choice-action" onClick={() => show((n) => n + 4)}>
          Ещё варианты · {items.length - limit}
          <ChevronDown />
        </button>
      )}
      {items.some(({ doc, citation }) => doc.pages[citation.hit.page - 1]?.layer) && <ScanHint />}
    </div>
  );
}

function ScanHint() {
  return (
    <p className="hint scan-hint">
      <ScanLine aria-hidden="true" />
      Текст распознан со скана. Сверьте числа с оригиналом.
    </p>
  );
}

function Neighbor({ text, expanded }: { text?: string; expanded: boolean }) {
  return text ? (
    <div className="neighbor" aria-hidden={!expanded}>
      <div>{text}</div>
    </div>
  ) : null;
}

export function Sources({
  sources,
  open,
  variant = "combined",
  thumbnail,
  identifyExamples,
}: SourceOptions & {
  sources: Match[];
  open: (s: Match, trigger?: HTMLElement) => void;
}) {
  const [expanded, toggle] = useState(false);
  const passage = useId();
  const single = sources.length === 1;
  const mode = single ? variant : "compact";
  const { doc, hit } = sources[0];
  const sheet = doc.pages[hit.page - 1];
  const context = useMemo(
    () => (sheet && (mode === "combined" || mode === "context") ? neighbors(sheet, hit.quote) : undefined),
    [sheet, hit.quote, mode],
  );
  const links = sources.map((source, i) => (
    <SourceLink
      identifyExamples={identifyExamples}
      key={i}
      {...source}
      index={i + 1}
      open={open}
      variant={mode}
      thumbnail={thumbnail}
    />
  ));
  const answer = (
    <>
      <div id={passage} className={"source-passage" + (mode === "context" || expanded ? " passage" : "")}>
        <Neighbor text={context?.before} expanded={expanded} />
        <div className="answer">
          {sources.map((source, i) => (
            <div key={i}>
              {source.hit.quote}
              {mode !== "context" && (
                <>
                  {" "}
                  <button
                    type="button"
                    className="cite"
                    aria-label={"Цитата " + (i + 1)}
                    onClick={(e) => open(source, e.currentTarget)}
                  >
                    {i + 1}
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
        <Neighbor text={context?.after} expanded={expanded} />
      </div>
      {context && (
        <button
          className="source-toggle"
          type="button"
          aria-expanded={expanded}
          aria-controls={passage}
          onClick={() => toggle(!expanded)}
        >
          <ChevronDown />
          {expanded ? "Скрыть контекст" : "Показать контекст"}
        </button>
      )}
    </>
  );
  const hint = sources.some(({ doc, hit }) => doc.pages[hit.page - 1]?.layer) && <ScanHint />;
  return mode === "context" ? (
    <>
      <div className="context-card">
        {links}
        {answer}
      </div>
      {hint}
    </>
  ) : (
    <>
      {answer}
      {hint}
      <div className="source-links">{links}</div>
    </>
  );
}
