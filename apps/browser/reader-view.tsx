import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Columns2,
  ArrowLeft,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  FileText,
  Minus,
  Plus,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";
import type { DocumentItem, Hit } from "./model";
import type { ReactNode } from "react";

export type Source = { doc: DocumentItem; hit?: Hit };
export type ReaderProps = Source & { close: () => void; wide: boolean; small: boolean; expand: () => void };
type Mode = "original" | "text" | "compare";

function PageText({ text, quote, ocr, page }: { text: string; quote?: string; ocr: boolean; page: number }) {
  const [feedback, report] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const index = quote ? text.indexOf(quote) : -1;
  useEffect(() => {
    const node = ref.current!;
    const mark = node.querySelector("mark");
    if (!mark) return;
    const center = () => {
      const pageBounds = node.getBoundingClientRect();
      const bounds = mark.getBoundingClientRect();
      node.scrollTop += bounds.top - pageBounds.top + (bounds.height - node.clientHeight) / 2;
    };
    const observer = new ResizeObserver(center);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => report(""), 2400);
    return () => clearTimeout(timer);
  }, [feedback]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      report("Скопировано");
    } catch {
      report("Выделите и скопируйте текст вручную");
    }
  }
  const success = feedback === "Скопировано";
  return (
    <div className="page-text">
      <div className="text-info">
        <div>
          <b>
            {ocr ? "Распознанный текст" : "Текст PDF"} · стр. {page}
          </b>
          {ocr && <small>Возможны ошибки. Сверьте с оригиналом.</small>}
        </div>
        {text.trim() && (
          <button
            className="icon"
            aria-label="Скопировать текст страницы"
            title="Скопировать текст страницы"
            onClick={copy}
          >
            {success ? <Check /> : <Copy />}
          </button>
        )}
        <span role="status">{feedback}</span>
      </div>
      <div key={page} className="transcript" ref={ref} tabIndex={0} role="region" aria-label="Текст страницы">
        {!text.trim() ? (
          ocr ? (
            "Текст не распознан. Посмотрите оригинал страницы."
          ) : (
            "На странице нет текста."
          )
        ) : quote && index >= 0 && index === text.lastIndexOf(quote) ? (
          <>
            {text.slice(0, index)}
            <mark>{quote}</mark>
            {text.slice(index + quote.length)}
          </>
        ) : (
          text
        )}
      </div>
    </div>
  );
}

export function ReaderView({
  renderPage,
  small,
  initialMode = "original",
  doc,
  hit,
  close,
  wide,
  expand,
}: ReaderProps & {
  renderPage: (params: { rotation: number; page: number; zoom: number }) => ReactNode;
  initialMode?: Mode;
}) {
  const [requested, choose] = useState<Mode>(initialMode);
  const mode = requested === "compare" && (small || !wide) ? "text" : requested;
  const showOriginal = mode !== "text";
  const hasScan = doc.pages.some((p) => p.layer);
  const [page, set] = useState(hit?.page ?? 1);
  const [rotation, rotate] = useState(0);
  const [zoom, scale] = useState(100);
  const panel = useRef<HTMLElement>(null);
  const md = doc.file.type === "text/markdown";
  const text = doc.pages[page - 1].text;
  const split = hit ? text.split(hit.quote) : [text];
  useEffect(() => {
    panel.current?.focus();
    if (md) panel.current?.querySelector("mark")?.scrollIntoView({ block: "center" });
  }, [md, hit]);
  return (
    <article ref={panel} tabIndex={-1} aria-label="Просмотр документа">
      <header>
        <button className="mobile icon" aria-label="Назад" onClick={close}>
          <ArrowLeft />
        </button>
        <FileText />
        <div className="filename">
          {doc.file.name}
          <small>
            {doc.prompt && "Пример · "}
            {md
              ? "Markdown"
              : doc.pages[page - 1].layer
                ? text.trim()
                  ? "Скан PDF · Текст распознан"
                  : "Скан PDF · Нет текста"
                : "PDF · Текст"}
          </small>
        </div>
        <button
          className="icon desktop"
          aria-label={wide ? "Свернуть" : "На весь экран"}
          onClick={() => {
            if (requested === "compare") choose("original");
            expand();
          }}
        >
          {wide ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button className="icon desktop" onClick={close} aria-label="Закрыть">
          <X />
        </button>
      </header>
      {hasScan && (
        <div role="group" aria-label="Вид страницы" className="segments reader-mode">
          <button aria-pressed={mode === "original"} onClick={() => choose("original")}>
            Оригинал
          </button>
          <button aria-pressed={mode === "text"} onClick={() => choose("text")}>
            {doc.pages[page - 1].layer ? "Распознанный текст" : "Текст PDF"}
          </button>
          {!small && (
            <button
              aria-pressed={mode === "compare"}
              onClick={() => {
                if (!wide) expand();
                choose("compare");
              }}
            >
              <Columns2 />
              Рядом
            </button>
          )}
        </div>
      )}
      <div className="tools">
        <button aria-label="Предыдущая страница" disabled={page <= 1} onClick={() => set(page - 1)}>
          <ChevronLeft />
        </button>
        <span>
          {page} / {doc.pages.length}
          {doc.pages[page - 1].layer ? " · OCR" : ""}
        </span>
        <button
          aria-label="Следующая страница"
          disabled={page >= doc.pages.length}
          onClick={() => set(page + 1)}
        >
          <ChevronRight />
        </button>
        {showOriginal && (
          <>
            {!md && (
              <button aria-label="Повернуть вправо" onClick={() => rotate((rotation + 90) % 360)}>
                <RotateCw />
              </button>
            )}
            <button aria-label="Уменьшить" disabled={zoom <= 80} onClick={() => scale(zoom - 10)}>
              <Minus />
            </button>
            {zoom}%
            <button aria-label="Увеличить" disabled={zoom >= 200} onClick={() => scale(zoom + 10)}>
              <Plus />
            </button>
          </>
        )}
      </div>
      <div className={"page-views " + mode}>
        <div
          hidden={!showOriginal}
          className="sheet"
          tabIndex={0}
          role="region"
          aria-label="Содержимое документа"
          key={page}
        >
          {md ? (
            <div className="markdown" style={{ fontSize: zoom + "%" }}>
              {split[0]}
              {hit && <mark>{hit.quote}</mark>}
              {split[1]}
            </div>
          ) : (
            renderPage({ rotation, page, zoom })
          )}
        </div>
        {mode !== "original" && (
          <PageText
            key={"text-" + page}
            text={text}
            quote={hit?.page === page ? hit.quote : undefined}
            ocr={!!doc.pages[page - 1].layer}
            page={page}
          />
        )}
      </div>
      <button className="back" onClick={close}>
        <ArrowLeft />
        {hit ? "Вернуться к ответу" : "К документам"}
      </button>
    </article>
  );
}
