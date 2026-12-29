import { useEffect, useRef, useState } from "react";
import { renderPage } from "./pdf";
import { ReaderView, type ReaderProps, type Source } from "./reader-view";
export type { Source } from "./reader-view";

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
    let width = 0;
    let frame = 0;
    const fit = () => {
      if (!node.clientWidth || width === node.clientWidth) return;
      width = node.clientWidth;
      const w = paper.offsetWidth,
        h = paper.offsetHeight;
      const scale = node.clientWidth / (rotation % 180 ? h : w);
      const x = rotation === 90 ? h : rotation === 180 ? w : 0;
      const y = rotation === 180 ? h : rotation === 270 ? w : 0;
      paper.style.transform =
        "scale(" + scale + ") translate(" + x + "px," + y + "px) rotate(" + rotation + "deg)";
      node.style.height = (rotation % 180 ? w : h) * scale + "px";
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        paper.querySelector("mark")?.scrollIntoView({ block: "center", inline: "center" }),
      );
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [loaded, rotation, zoom]);
  useEffect(() => {
    const node = ref.current!;
    let active = true;

    node.textContent = "Открываем страницу…";
    // Paging through text alone should not start a PDF worker for each hidden page.
    const visible = new ResizeObserver(() => {
      if (!node.clientWidth) return;
      visible.disconnect();
      void renderPage(doc, page, hit ?? null)
        .then((sheet) => {
          if (!active) return;
          node.replaceChildren(sheet);
          show(true);
        })
        .catch(() => {
          if (active) node.textContent = "Не удалось показать страницу или выделить цитату.";
        });
    });
    visible.observe(node);
    return () => {
      visible.disconnect();
      active = false;
    };
  }, [doc, page, hit]);
  return <div ref={ref} className="paper" style={{ width: zoom + "%" }} aria-label={"Страница " + page} />;
}

export function Reader(props: ReaderProps) {
  return <ReaderView {...props} renderPage={(view) => <Sheet {...view} doc={props.doc} hit={props.hit} />} />;
}
