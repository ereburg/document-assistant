import { useEffect, useRef, useState } from "react";
import {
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
import { renderPage } from "./pdf";

export type Source = { doc: DocumentItem; hit?: Hit };
function Sheet({
  doc,
  page,
  hit,
  zoom,
  rotation,
}: { rotation: number; page: number; zoom: number } & Source) {
  const ref = useRef<HTMLDivElement>(null);
  const [loaded, show] = useState(false);
  useEffect(() => {
    if (!loaded) return;
    const paper = ref.current!.firstElementChild as HTMLElement;
    if (!paper) return;
    const node = ref.current!;
    const fit = () => {
      const w = paper.offsetWidth,
        h = paper.offsetHeight;
      const scale = node.clientWidth / (rotation % 180 ? h : w);
      const x = rotation === 90 ? h : rotation === 180 ? w : 0;
      const y = rotation === 180 ? h : rotation === 270 ? w : 0;
      paper.style.transform =
        "scale(" + scale + ") translate(" + x + "px," + y + "px) rotate(" + rotation + "deg)";
      node.style.height = (rotation % 180 ? w : h) * scale + "px";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    const frame = requestAnimationFrame(() =>
      paper.querySelector("mark")?.scrollIntoView({ block: "center", inline: "center" }),
    );
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [loaded, rotation, zoom]);
  useEffect(() => {
    const node = ref.current!;
    let active = true;

    node.textContent = "Открываем страницу…";
    void renderPage(doc, page, hit ?? null)
      .then((sheet) => {
        if (!active) return;
        node.replaceChildren(sheet);
        show(true);
      })
      .catch(() => {
        if (active) node.textContent = "Не удалось показать страницу или выделить цитату.";
      });
    return () => {
      active = false;
    };
  }, [doc, page, hit]);
  return <div ref={ref} className="paper" style={{ width: zoom + "%" }} aria-label={"Страница " + page} />;
}

export function Reader({
  doc,
  hit,
  close,
  wide,
  expand,
}: { close: () => void; wide: boolean; expand: () => void } & Source) {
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
            {md ? "Markdown" : doc.pages[page - 1].layer ? "Скан PDF · Текст распознан" : "PDF · Текст"}
          </small>
        </div>
        <button className="icon desktop" aria-label={wide ? "Свернуть" : "На весь экран"} onClick={expand}>
          {wide ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button className="icon desktop" onClick={close} aria-label="Закрыть">
          <X />
        </button>
      </header>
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
      </div>
      <div className="sheet" tabIndex={0} role="region" aria-label="Содержимое документа" key={page}>
        {md ? (
          <div className="markdown" style={{ fontSize: zoom + "%" }}>
            {split[0]}
            {hit && <mark>{hit.quote}</mark>}
            {split[1]}
          </div>
        ) : (
          <Sheet rotation={rotation} doc={doc} page={page} zoom={zoom} hit={hit} />
        )}
      </div>
      <button className="back" onClick={close}>
        <ArrowLeft />
        {hit ? "Вернуться к ответу" : "К документам"}
      </button>
    </article>
  );
}
