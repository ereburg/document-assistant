import { Header, Toolbar } from "@context/ui/workspace";
import { ReaderModes, PageText, CitedText, type ReaderMode as Mode } from "@context/ui/reader";
import { tabPanel } from "@context/ui/states";
import { Action, IconAction } from "@context/ui/button";
import {
  BackIcon,
  CloseIcon,
  CollapseIcon,
  ExpandIcon,
  NextPageIcon,
  PreviousPageIcon,
  RotateIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@context/ui/icons";
import { useId, useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import type { DocumentItem, Hit } from "./model";
import type { ReactNode } from "react";

export type Source = { doc: DocumentItem; hit?: Hit };
export type ReaderProps = Source & {
  ask?: () => void;
  close: () => void;
  wide: boolean;
  small: boolean;
  expand: () => void;
};
export function ReaderView({
  renderPage,
  ask,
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
  const id = useId();
  const [requested, choose] = useState<Mode>(initialMode);
  const mode = requested === "compare" && (small || !wide) ? "text" : requested;
  const showOriginal = mode !== "text";
  const [page, set] = useState(hit?.page ?? 1);
  const [rotation, rotate] = useState(0);
  const [zoom, scale] = useState(100);
  const panel = useRef<HTMLElement>(null);
  const md = doc.file.type === "text/markdown";
  const text = doc.pages[page - 1].text;
  const quote = hit?.page === page ? hit.quote : undefined;
  useEffect(() => {
    panel.current?.focus();
    if (md) panel.current?.querySelector("mark")?.scrollIntoView({ block: "center" });
  }, [md, hit]);
  return (
    <article ref={panel} tabIndex={-1} aria-label="Просмотр документа">
      <Header>
        <IconAction className="mobile icon" label="Назад" onClick={close}>
          <BackIcon />
        </IconAction>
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
        <IconAction
          className="icon desktop"
          label={wide ? "Свернуть" : "На весь экран"}
          onClick={() => {
            if (requested === "compare") choose("original");
            expand();
          }}
        >
          {wide ? <CollapseIcon /> : <ExpandIcon />}
        </IconAction>
        <IconAction className="icon desktop" onClick={close} label="Закрыть">
          <CloseIcon />
        </IconAction>
      </Header>
      {!md && (
        <ReaderModes
          id={id}
          mode={mode}
          scanned={!!doc.pages[page - 1].layer}
          small={small}
          change={(next) => {
            if (next === "compare" && !wide) expand();
            choose(next);
          }}
        />
      )}
      <Toolbar className="tools" label="Навигация и масштаб">
        <IconAction label="Предыдущая страница" disabled={page <= 1} onClick={() => set(page - 1)}>
          <PreviousPageIcon />
        </IconAction>
        <span>
          {page} / {doc.pages.length}
          {doc.pages[page - 1].layer ? " · OCR" : ""}
        </span>
        <IconAction
          label="Следующая страница"
          disabled={page >= doc.pages.length}
          onClick={() => set(page + 1)}
        >
          <NextPageIcon />
        </IconAction>
        {showOriginal && (
          <>
            {!md && (
              <IconAction label="Повернуть вправо" onClick={() => rotate((rotation + 90) % 360)}>
                <RotateIcon />
              </IconAction>
            )}
            <IconAction label="Уменьшить" disabled={zoom <= 80} onClick={() => scale(zoom - 10)}>
              <ZoomOutIcon />
            </IconAction>
            {zoom}%
            <IconAction label="Увеличить" disabled={zoom >= 200} onClick={() => scale(zoom + 10)}>
              <ZoomInIcon />
            </IconAction>
          </>
        )}
      </Toolbar>
      <div className={"page-views " + mode} {...(!md ? tabPanel(id, mode) : {})}>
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
              <CitedText text={text} quote={quote} />
            </div>
          ) : (
            renderPage({ rotation, page, zoom })
          )}
        </div>
        {mode !== "original" && (
          <PageText
            key={"text-" + page}
            text={text}
            quote={quote}
            ocr={!!doc.pages[page - 1].layer}
            page={page}
          />
        )}
      </div>
      <Toolbar className="reader-return" label="Возврат">
        <Action className="back" onClick={close}>
          <BackIcon />
          {hit ? "Вернуться к ответу" : "К документам"}
        </Action>
        {ask && <Action onClick={ask}>Спросить по файлу</Action>}
        {hit && hit.page !== page && (
          <Action
            onClick={() => {
              set(hit.page);
              panel.current?.focus({ preventScroll: true });
            }}
          >
            К цитате
          </Action>
        )}
      </Toolbar>
    </article>
  );
}
