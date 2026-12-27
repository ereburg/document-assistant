"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, TextLayer, RenderTask } from "pdfjs-dist";
import { makeOcrLayer } from "@/features/read-pdf/ui/ocr-layer";
import { useResource } from "@/shared/lib/use-resource";
import { ocrLayer, type OcrLayer } from "@/entities/chat-message/model/contracts";
import { pdfMatch } from "@/entities/chat-message/model/pdf-match";
import { RotateCw } from "lucide-react";
import { Button } from "@/shared/ui/context/button";
import { Spinner } from "@/shared/ui/context/spinner";

type Props = {
  id: string;
  number: number;
  zoom: number;
  scanned?: boolean;
  context?: string;
  range?: readonly [number, number];
  children: ReactNode;
};

export function PdfPage({ enabled, ...props }: Props & { enabled?: boolean }) {
  return enabled ? <Original key={props.id} {...props} /> : props.children;
}

function Original({ id, number, scanned, zoom, context = "", range, children }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [rotation, setRotation] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [textOnly, setTextOnly] = useState(false);
  const url = "/api/documents/" + encodeURIComponent(id) + "/original";
  useEffect(() => {
    let closed = false;
    let task: PDFDocumentLoadingTask | undefined;
    const controller = new AbortController();
    async function open() {
      const [lib, response] = await Promise.all([
        import("pdfjs-dist"),
        fetch(url, { cache: "no-store", signal: controller.signal }),
      ]);
      if (!response.ok) throw new Error("PDF unavailable");
      const data = await response.arrayBuffer();
      if (closed) return;
      const assets = new URL("/pdfjs/", location.origin).href;
      lib.GlobalWorkerOptions.workerSrc = assets + "build/pdf.worker.min.mjs?v=" + lib.version;
      task = lib.getDocument({
        data,
        cMapUrl: assets + "cmaps/",
        cMapPacked: true,
        standardFontDataUrl: assets + "standard_fonts/",
        wasmUrl: assets + "wasm/",
        iccUrl: assets + "iccs/",
      });
      const doc = await task.promise;
      if (!closed) setPdf(doc);
    }
    void open().catch(() => {
      if (!closed) setFailed(true);
    });
    return () => {
      closed = true;
      controller.abort();
      void task?.destroy();
    };
  }, [url, attempt]);

  return (
    <>
      <div className="pdf-options">
        {scanned && (
          <span className="ocr-label" title="Текст распознан автоматически. Сверяйте с оригиналом.">
            OCR
          </span>
        )}
        {failed && <span role="alert">Оригинал недоступен</span>}
        {!failed && !textOnly && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Повернуть страницу"
            onClick={() => setRotation((rotation + 90) % 360)}
          >
            <RotateCw />
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            if (failed) {
              setPdf(undefined);
              setFailed(false);
              setAttempt(attempt + 1);
              setTextOnly(false);
            } else setTextOnly(!textOnly);
          }}
        >
          {failed ? "Повторить" : textOnly ? "Показать PDF" : "Текст"}
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <a href={url} download>
            Скачать PDF
          </a>
        </Button>
      </div>
      {textOnly || failed ? (
        children
      ) : pdf ? (
        <PageWithLayer
          key={number}
          pdf={pdf}
          rotation={rotation}
          number={number}
          zoom={zoom}
          context={context}
          scanUrl={scanned ? "/api/documents/" + encodeURIComponent(id) + "/ocr?page=" + number : undefined}
          range={range}
          onFailure={setFailed}
        />
      ) : (
        <p className="pdf-loading" role="status">
          <Spinner />
          Открываю PDF…
        </p>
      )}
    </>
  );
}

type Layer = { layer: Pick<TextLayer, "textDivs" | "textContentItemsStr">; width: number };
type CanvasProps = {
  pdf: PDFDocumentProxy;
  rotation: number;
  number: number;
  zoom: number;
  context: string;
  range?: readonly [number, number];
  onFailure: (failed: boolean) => void;
};

function PageWithLayer({ scanUrl, ...props }: CanvasProps & { scanUrl?: string }) {
  return scanUrl ? <ScannedPage url={scanUrl} {...props} /> : <PageCanvas {...props} />;
}

function ScannedPage({ url, ...props }: CanvasProps & { url: string }) {
  const { data, error, refresh } = useResource(url, ocrLayer, "Не удалось загрузить распознанный текст");
  return (
    <>
      {error && (
        <Button variant="ghost" size="sm" onClick={refresh}>
          Повторить загрузку OCR
        </Button>
      )}
      <PageCanvas {...props} scan={data} context={data ? props.context : ""} />
    </>
  );
}

function PageCanvas({
  pdf,
  rotation,
  number,
  zoom,
  context,
  range,
  onFailure,
  scan,
}: CanvasProps & { scan?: OcrLayer }) {
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [rendered, setRendered] = useState<Layer>();
  const [miss, setMiss] = useState(false);
  const size = Math.round((width * zoom) / 100);
  useEffect(() => {
    const node = frame.current!;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!size) return;
    let closed = false;
    let render: RenderTask | undefined;
    let layer: TextLayer | undefined;
    async function paint() {
      const [page, lib] = await Promise.all([pdf.getPage(number), import("pdfjs-dist")]);
      if (closed) return;
      const angle = (page.rotate + rotation) % 360;
      const unit = page.getViewport({ scale: 1, rotation: angle });
      const viewport = page.getViewport({ scale: size / unit.width, rotation: angle });
      const { width: w, height: h } = viewport;
      const density = Math.min(
        window.devicePixelRatio || 1,
        Math.sqrt(12000000 / (w * h)),
        8192 / Math.max(w, h),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * density));
      canvas.height = Math.max(1, Math.round(h * density));
      canvas.setAttribute("aria-hidden", "true");
      render = page.render({
        canvas,
        viewport,
        transform: [canvas.width / w, 0, 0, canvas.height / h, 0, 0],
      });
      await render.promise;
      if (closed) return;
      const container = document.createElement("div");
      container.className = "pdf-text";
      container.style.setProperty("--total-scale-factor", String(viewport.scale * viewport.userUnit));
      let text: Layer["layer"];
      if (scan) {
        text = makeOcrLayer(container, scan, rotation, w, h);
      } else {
        layer = new lib.TextLayer({ container, viewport, textContentSource: page.streamTextContent() });
        await layer.render();
        text = layer;
      }
      if (closed) return;
      const node = sheet.current!;
      node.style.width = size + "px";
      node.style.height = h + "px";
      node.replaceChildren(canvas, container);
      setRendered({ layer: text, width: size });
      page.cleanup();
    }
    void paint().catch(() => {
      if (!closed) onFailure(true);
    });
    return () => {
      closed = true;
      render?.cancel();
      layer?.cancel();
    };
  }, [pdf, number, size, onFailure, rotation, scan]);

  const start = range?.[0] ?? 0;
  const end = range?.[1] ?? context.length;
  useEffect(() => {
    if (!rendered) return;
    const { textDivs, textContentItemsStr: runs } = rendered.layer;
    const matches = context ? pdfMatch(runs, context, start, end) : [];
    const marks = matches.map(({ index, from, to }) => {
      const mark = document.createElement("mark");
      const run = runs[index];
      mark.textContent = run.slice(from, to);
      textDivs[index].replaceChildren(run.slice(0, from), mark, run.slice(to));
      return mark;
    });
    const tick = requestAnimationFrame(() => {
      setMiss(!!context && !marks.length);
      const parent = frame.current?.parentElement;
      if (!parent) return;
      if (!marks.length) {
        parent.scrollTo(0, 0);
        return;
      }
      const box = marks[0].getBoundingClientRect();
      const bounds = parent.getBoundingClientRect();
      const last = marks[marks.length - 1].getBoundingClientRect();
      if (
        box.top < bounds.top + 42 ||
        box.bottom > bounds.bottom - 12 ||
        last.bottom > bounds.bottom - 12 ||
        last.top < bounds.top + 42
      ) {
        parent.scrollTop += Math.min(box.top, last.top) - bounds.top - bounds.height * 0.3;
      }
      if (box.left < bounds.left || box.right > bounds.right) {
        parent.scrollLeft += box.left - bounds.left - Math.max(24, (bounds.width - box.width) / 2);
      }
    });
    return () => {
      cancelAnimationFrame(tick);
      for (const { index } of matches) textDivs[index].textContent = runs[index];
    };
  }, [rendered, context, start, end]);

  return (
    <div ref={frame} className="pdf-frame">
      {miss && (
        <p role="status" className="pdf-notice">
          Не удалось точно выделить фрагмент. Откройте «Текст» для сверки.
        </p>
      )}
      {!rendered && (
        <p className="pdf-loading" role="status">
          <Spinner />
          Готовлю страницу…
        </p>
      )}
      <div
        ref={sheet}
        className="pdf-sheet"
        role="region"
        tabIndex={0}
        aria-label={"Страница PDF " + number}
        aria-busy={rendered?.width !== size}
      />
    </div>
  );
}
