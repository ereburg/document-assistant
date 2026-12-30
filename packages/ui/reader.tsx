"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { pdfMatch } from "@context/core/pdf-match";
import { Columns2 } from "lucide-react";
import { Tabs } from "./states";
import { Alert, Tooltip } from "./feedback";
import { IconAction } from "./button";
import { CopyIcon, DoneIcon } from "./icons";

export type ReaderMode = "original" | "text" | "compare";

export function CitedText({
  text,
  quote,
  range,
}: {
  text: string;
  quote?: string;
  range?: readonly [number, number];
}) {
  const match = useMemo(
    () => (quote ? pdfMatch([text], quote, range?.[0], range?.[1])[0] : undefined),
    [text, quote, range],
  );
  if (!quote) return text;
  if (!match)
    return (
      <>
        <Alert tone="warning" className="citation-warning">
          Не удалось однозначно выделить цитату. Сверьте текст страницы.
        </Alert>
        {text}
      </>
    );
  return (
    <>
      {text.slice(0, match.from)}
      <mark>{text.slice(match.from, match.to)}</mark>
      {text.slice(match.to)}
    </>
  );
}

export function PageText({
  text,
  quote,
  ocr,
  page,
  range,
  zoom,
}: {
  text: string;
  quote?: string;
  ocr: boolean;
  page: number;
  range?: readonly [number, number];
  zoom?: number;
}) {
  const [feedback, report] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const [start, end] = range ?? [];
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
  }, [page, text, quote, start, end, zoom]);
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
          <Tooltip
            text="Скопировать текст страницы"
            describe={false}
            trigger={
              <IconAction className="icon" label="Скопировать текст страницы" onClick={copy}>
                {success ? <DoneIcon /> : <CopyIcon />}
              </IconAction>
            }
          />
        )}
        <span role="status">{feedback}</span>
      </div>
      <div
        key={page}
        className="transcript"
        style={zoom ? { fontSize: zoom / 100 + "rem" } : undefined}
        ref={ref}
        tabIndex={0}
        role="region"
        aria-label="Текст страницы"
      >
        {!text.trim() ? (
          ocr ? (
            "Текст не распознан. Посмотрите оригинал страницы."
          ) : (
            "На странице нет текста."
          )
        ) : (
          <CitedText text={text} quote={quote} range={range} />
        )}
      </div>
    </div>
  );
}

export function ReaderModes({
  id,
  mode,
  scanned,
  small,
  change,
}: {
  id: string;
  mode: ReaderMode;
  scanned: boolean;
  small: boolean;
  change: (mode: ReaderMode) => void;
}) {
  return (
    <Tabs<ReaderMode>
      panelId={id}
      label="Вид страницы"
      className="reader-mode"
      value={mode}
      items={[
        { value: "original", label: "Оригинал" },
        { value: "text", label: scanned ? "Распознанный текст" : "Текст PDF" },
        ...(!small
          ? [
              {
                value: "compare" as const,
                label: (
                  <>
                    <Columns2 />
                    Рядом
                  </>
                ),
              },
            ]
          : []),
      ]}
      onChange={change}
    />
  );
}
