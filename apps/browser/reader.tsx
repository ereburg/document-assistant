import { Skeleton } from "@context/ui/states";
import { Alert, AlertTitle } from "@context/ui/feedback";
import { useEffect, useRef, useState } from "react";
import { handoutPage } from "@context/core/demo-scan";
import { renderPage, isHandout } from "./pdf";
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
  const [loaded, show] = useState<"matched" | "unmatched">();
  const [failed, fail] = useState(false);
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
    // Updating an observed page height during delivery triggers a loop warning in WebKit.
    let pending = 0;
    const observer = new ResizeObserver(() => {
      if (width === node.clientWidth) return;
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(fit);
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(pending);
      cancelAnimationFrame(frame);
    };
  }, [loaded, rotation, zoom]);
  useEffect(() => {
    const node = ref.current!;
    let active = true;

    // Paging through text alone should not start a PDF worker for each hidden page.
    const visible = new ResizeObserver(() => {
      if (!node.clientWidth) return;
      visible.disconnect();
      void renderPage(doc, page, hit ?? null)
        .then(({ sheet, unmatched }) => {
          if (!active) return;
          node.replaceChildren(sheet);
          show(unmatched ? "unmatched" : "matched");
        })
        .catch(() => {
          if (active) fail(true);
        });
    });
    visible.observe(node);
    return () => {
      visible.disconnect();
      active = false;
    };
  }, [doc, page, hit]);
  return (
    <>
      {!loaded &&
        (failed ? (
          <Alert tone="error">
            <AlertTitle>Не удалось показать оригинал</AlertTitle>
            Переключитесь на текст страницы.
          </Alert>
        ) : (
          <div role="status" className="page-placeholder">
            Открываем страницу…
            <Skeleton style={{ width: "92%" }} />
            <Skeleton style={{ width: "68%" }} />
            <Skeleton style={{ width: "80%" }} />
          </div>
        ))}
      {loaded === "unmatched" && (
        <Alert tone="warning" className="citation-warning">
          Не удалось однозначно выделить цитату. Сверьте оригинал страницы.
        </Alert>
      )}
      <div ref={ref} className="paper" style={{ width: zoom + "%" }} aria-label={"Страница " + page} />
    </>
  );
}

export function Reader(props: ReaderProps) {
  // Older offline libraries contain the original OCR cache. Present a corrected
  // view of the exact demo asset without rewriting saved files or chat history.
  const [fixed, setFixed] = useState<Source["doc"]>();
  const original = props.doc;
  useEffect(() => {
    const layer = original.pages[1]?.layer;
    if (!layer || original.pages.length !== 2) return;
    let live = true;
    void isHandout(original.file)
      .then((match) => {
        if (!live || !match) return;
        const page = handoutPage(layer);
        if (page.text !== original.pages[1].text) setFixed({ ...original, pages: [original.pages[0], page] });
      })
      .catch(() => {
        /* The saved copy remains readable. */
      });
    return () => {
      live = false;
    };
  }, [original]);
  const doc = fixed?.file === original.file ? fixed : original;
  return (
    <ReaderView {...props} doc={doc} renderPage={(view) => <Sheet {...view} doc={doc} hit={props.hit} />} />
  );
}
