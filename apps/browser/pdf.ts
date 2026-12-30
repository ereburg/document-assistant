import { handoutPage } from "@context/core/demo-scan";
import { highlight, highlightScan, scanThumbnail } from "./thumbnail";
import { bounded, checkSize, openLimit, pageQueue, PdfIssue, rasterScale } from "./processing";
import { encodeScan } from "./scan-image";
import { clearGrid, hasGrid, tableScale } from "./table-scan";
import type { PDFPageProxy } from "pdfjs-dist";
import type { Worker } from "tesseract.js";
import { recognizedPage } from "@context/core/recognized-page";
import { makeOcrLayer } from "@context/ui/ocr-layer";
import { pdfMatch } from "@context/core/pdf-match";
import type { LocalPdf, Sheet, Hit, DocumentItem } from "./model";

declare global {
  interface ImportMetaEnv {
    readonly DEMO_SHA256: string;
    readonly DEMO_BYTES: number;
  }
}

const resource = (path: string) => new URL(path, document.baseURI).href;

const opened = new WeakSet<File>();

async function open<T>(
  file: File,
  run: (pdf: import("pdfjs-dist").PDFDocumentProxy) => Promise<T>,
  signal = new AbortController().signal,
) {
  signal.throwIfAborted();
  const [{ getDocument, GlobalWorkerOptions }, data] = await bounded(
    Promise.all([import("pdfjs-dist"), file.arrayBuffer()]),
    signal,
    openLimit,
    "Чтение файла",
  );
  signal.throwIfAborted();
  GlobalWorkerOptions.workerSrc = resource("pdf/build/pdf.worker.min.mjs");
  const task = getDocument({
    data,
    cMapUrl: resource("pdf/cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: resource("pdf/standard_fonts/"),
    wasmUrl: resource("pdf/wasm/"),
    iccUrl: resource("pdf/iccs/"),
    maxImageSize: 16000000,
  });
  try {
    const pdf = await bounded(task.promise, signal, openLimit, "Открытие PDF");
    opened.add(file);
    return await run(pdf);
  } finally {
    await task.destroy();
  }
}

async function raster(page: PDFPageProxy, fit = rasterScale) {
  const base = page.getViewport({ scale: 1 });
  const scale = fit(base.width, base.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    await page.render({ canvas, viewport }).promise;
  } catch (error) {
    canvas.width = canvas.height = 0;
    throw error;
  }
  return { canvas, viewport };
}

function scanGrid(canvas: HTMLCanvasElement, clear: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PdfIssue("Не хватает памяти для скана. Закройте другие вкладки и повторите.");
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  try {
    if (!clear) return hasGrid(image);
    if (!clearGrid(image)) return false;
    ctx.putImageData(image, 0, 0);
    return true;
  } finally {
    // Drop the temporary RGBA copy before encoding the page on mobile Safari.
    image.data.buffer.transfer?.(0);
  }
}

async function needsOcr(page: PDFPageProxy, text: string) {
  if (!text) return true;
  if (text.length > 100) return false;
  // A short native header or page number can sit on top of a scan.
  const { OPS } = await import("pdfjs-dist");
  const ops = await page.getOperatorList();
  return ops.fnArray.some((op, i) => {
    const args = ops.argsArray[i];
    if (op === OPS.paintImageXObject) return args[1] * args[2] >= 250000;
    if (op === OPS.paintInlineImageXObject) return args[0].width * args[0].height >= 250000;
    return false;
  });
}

export type PageProgress = {
  page: number;
  pages: number;
  ocr?: number;
};

export async function ingest(
  file: File,
  report: (value: PageProgress) => void,
  signal: AbortSignal,
): Promise<LocalPdf> {
  checkSize(file.size);
  let worker: Worker | undefined;
  let stopped = false;
  let stage: PageProgress;
  // Limit reuse to identical, losslessly encoded pages of this PDF. No pixels
  // or user data survive the job, and native text fallback remains per page.
  const scans = new Map<string, Sheet>();
  const progress = (value: PageProgress) => {
    if (!stopped && !signal.aborted) report(value);
  };
  async function start() {
    const { createWorker, OEM } = await import("tesseract.js");
    if (stopped || signal.aborted) throw new DOMException("Отменено", "AbortError");
    const failure = Promise.withResolvers<never>();
    const loading = createWorker("rus+eng", OEM.LSTM_ONLY, {
      workerPath: resource("ocr/worker.min.js"),
      corePath: resource("ocr/"),
      langPath: resource("ocr"),
      workerBlobURL: false,
      cacheMethod: "none",
      errorHandler: () =>
        failure.reject(new PdfIssue("Не удалось загрузить распознавание. Проверьте офлайн-ресурсы.")),
      logger: ({ status, progress: value }) => {
        if (status === "recognizing text") progress({ ...stage, ocr: value });
      },
    });
    const instance = await Promise.race([loading, failure.promise]);
    if (stopped || signal.aborted) {
      await instance.terminate();
      throw new DOMException("Отменено", "AbortError");
    }
    worker = instance;
    return instance;
  }
  try {
    return await open(
      file,
      async (pdf) => {
        try {
          // One worker and at most one prepared PNG. Stay sequential on low-memory
          // devices and browsers that do not report an approximate memory class.
          const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
          const prefetch = (memory ?? 0) >= 8 && navigator.hardwareConcurrency >= 4;
          let engine: Promise<Worker> | undefined;
          function active() {
            if (stopped || signal.aborted) throw new DOMException("Отменено", "AbortError");
          }
          async function prepare(n: number) {
            const page = await pdf.getPage(n);
            let released = false;
            try {
              const { items } = await page.getTextContent();
              const text = items
                .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : ""))
                .join("")
                .trim();
              if (!(await needsOcr(page, text))) return { text };
              active();
              if (stage.page === n) {
                stage = { ...stage, ocr: 0 };
                progress(stage);
              }
              // Load the engine while rendering the first scan. Observe rejection
              // immediately in case rendering fails or is cancelled first.
              if (!engine) {
                engine = start();
                void engine.catch(() => {});
              }
              let { canvas } = await raster(page);
              try {
                active();
                let table = false;
                if (scanGrid(canvas, false)) {
                  canvas.width = canvas.height = 0;
                  ({ canvas } = await raster(page, tableScale));
                  active();
                  table = scanGrid(canvas, true);
                }
                released = page.cleanup();
                const { blob, width, height } = await encodeScan(canvas);
                active();
                const key =
                  scans.size || n < pdf.numPages ? String(table) + ":" + (await fingerprint(blob)) : "";
                return { text, scan: { blob, width, height, table, key, engine } };
              } finally {
                if (canvas.width) canvas.width = canvas.height = 0;
              }
            } finally {
              if (!released) page.cleanup();
            }
          }
          let next: ReturnType<typeof prepare> | undefined;
          const pages = await pageQueue<Sheet>(pdf.numPages, signal, async (n) => {
            stage = { page: n, pages: pdf.numPages };
            progress(stage);
            const { text, scan } = await (next ?? prepare(n));
            next = undefined;
            active();
            if (!scan) return { text };
            if (stage.ocr === undefined) {
              stage = { ...stage, ocr: 0 };
              progress(stage);
            }
            const { blob, width, height, table, key, engine } = scan;
            const previous = scans.get(key);
            if (previous) return previous;
            const instance = await engine;
            active();
            if (prefetch && !table && n < pdf.numPages) {
              next = prepare(n + 1);
              // The queue awaits this promise on the next step, unless cancelled.
              void next.catch(() => {});
            }
            const { data } = await instance.recognize(blob, {}, { blocks: true });
            const sheet = recognizedPage(data.blocks ?? [], width, height, table);
            if (key && sheet.text) scans.set(key, sheet);
            return sheet.text || !text ? sheet : { text };
          });
          if (!pages.some((page) => page.text))
            throw new PdfIssue("Не удалось распознать текст в PDF. Проверьте качество скана.");
          if (pages.length === 2 && pages[1].layer && (await isHandout(file)))
            pages[1] = handoutPage(pages[1].layer);
          return { file, pages };
        } finally {
          stopped = true;
          await worker?.terminate();
        }
      },
      signal,
    );
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof PdfIssue) throw error;
    if (error instanceof RangeError && /memory|allocation|array buffer/i.test(error.message))
      throw new PdfIssue("Не хватает памяти для скана. Закройте другие вкладки и повторите.");
    if (error instanceof Error && error.name === "PasswordException")
      throw new PdfIssue("PDF защищён паролем. Выберите файл без защиты.");
    if (error instanceof Error && error.name === "InvalidPDFException")
      throw new PdfIssue("PDF повреждён или имеет неверный формат.");
    throw new PdfIssue("Не удалось прочитать PDF. Проверьте файл и повторите попытку.");
  }
}

async function fingerprint(blob: Blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function isHandout(file: File) {
  return (
    file.size === import.meta.env.DEMO_BYTES && (await fingerprint(file)) === import.meta.env.DEMO_SHA256
  );
}

async function preview(doc: DocumentItem, n: number) {
  if (doc.id !== "scan" || n !== 2 || !doc.pages[n - 1]?.layer) return;
  // A restored library may contain a different revision of the example.
  if (!(await isHandout(doc.file))) return;
  const image = new Image();
  image.alt = "";
  image.src = resource("example.webp");
  await image.decode();
  return image;
}

// Opening a saved chat must not start a PDF worker download.
export function localThumbnail(doc: DocumentItem, hit: Hit, signal: AbortSignal) {
  return opened.has(doc.file) ? thumbnail(doc, hit, signal) : exampleThumbnail(doc, hit, signal);
}

async function exampleThumbnail(doc: DocumentItem, hit: Hit, signal: AbortSignal) {
  const image = await preview(doc, hit.page);
  signal.throwIfAborted();
  if (image) return scanThumbnail(image, doc.pages[hit.page - 1].layer!, hit.quote);
}

async function renderThumbnail(doc: DocumentItem, hit: Hit, signal: AbortSignal) {
  signal.throwIfAborted();
  const example = await exampleThumbnail(doc, hit, signal).catch(() => undefined);
  if (example) return example;
  return open(
    doc.file,
    async (pdf) => {
      const page = await pdf.getPage(hit.page);
      signal.throwIfAborted();
      const { canvas, viewport } = await raster(page, (w, h) =>
        Math.min(rasterScale(w, h), 216 / w, 288 / h),
      );
      const ctx = canvas.getContext("2d")!;
      highlight(ctx);
      const layer = doc.pages[hit.page - 1].layer;
      if (layer) {
        ctx.scale(canvas.width / layer.width, canvas.height / layer.height);
        highlightScan(ctx, layer, hit.quote);
      } else {
        const { items } = await page.getTextContent();
        const runs = items.filter((item) => "str" in item);
        // Paint only unambiguous horizontal runs. The reader handles full text geometry.
        for (const { index, from, to } of pdfMatch(
          runs.map((item) => item.str),
          hit.quote,
        )) {
          const { transform, width, height, str, dir } = runs[index];
          const [a, b, c, d, x, y] = transform;
          if (b || c || a <= 0 || d <= 0 || dir !== "ltr") continue;
          const unit = width / str.length;
          const [left, top] = viewport.convertToViewportPoint(x + unit * from, y + height);
          const [right, bottom] = viewport.convertToViewportPoint(x + unit * to, y - height * 0.2);
          ctx.fillRect(left, top, right - left, bottom - top);
        }
      }
      return canvas;
    },
    signal,
  );
}

// Keep only one PDF worker busy for previews, even when restoring a long thread.
let pending = Promise.resolve();
export function thumbnail(doc: DocumentItem, hit: Hit, signal: AbortSignal) {
  const task = pending.then(() => renderThumbnail(doc, hit, signal));
  pending = task.then(
    () => {},
    () => {},
  );
  return task;
}

export async function renderPage(doc: DocumentItem, n: number, hit: Hit | null) {
  const sheet = document.createElement("div");
  sheet.style.position = "relative";
  sheet.style.transformOrigin = "top left";
  const overlay = document.createElement("div");
  overlay.className = "pdf-text";
  const { layer } = doc.pages[n - 1];
  function mount(media: HTMLCanvasElement | HTMLImageElement) {
    sheet.style.width = media.width + "px";
    sheet.append(media, overlay);
    if (layer) return makeOcrLayer(overlay, layer, 0, media.width, media.height);
  }
  const image = await preview(doc, n).catch(() => undefined);
  const text =
    (image && mount(image)) ??
    (await open(doc.file, async (pdf) => {
      const page = await pdf.getPage(n);
      const { canvas, viewport } = await raster(page);
      const ocr = mount(canvas);
      if (ocr) return ocr;
      const { TextLayer } = await import("pdfjs-dist");
      overlay.style.setProperty("--total-scale-factor", String(viewport.scale));
      const native = new TextLayer({
        container: overlay,
        viewport,
        textContentSource: await page.getTextContent(),
      });
      await native.render();
      return native;
    }));
  let unmatched = false;
  if (hit?.page === n) {
    const ranges = pdfMatch(text.textContentItemsStr, hit.quote);
    // An ambiguous match must not prevent inspection of the original page.
    unmatched = !ranges.length;
    for (const { index, from, to } of ranges) {
      const span = text.textDivs[index];
      const value = text.textContentItemsStr[index];
      const mark = document.createElement("mark");
      mark.textContent = value.slice(from, to);
      span.replaceChildren(value.slice(0, from), mark, value.slice(to));
    }
  }
  return { sheet, unmatched };
}
