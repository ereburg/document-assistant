import { bounded, checkSize, openLimit, pageQueue, PdfIssue, rasterScale } from "./processing";
import { encodeScan } from "./scan-image";
import { clearGrid, hasGrid, tableScale } from "./table-scan";
import { OPS, getDocument, GlobalWorkerOptions, TextLayer, type PDFPageProxy } from "pdfjs-dist";
import { createWorker, OEM, type Worker } from "tesseract.js";
import { recognizedPage } from "@context/core/recognized-page";
import { makeOcrLayer } from "@context/ui/ocr-layer";
import { pdfMatch } from "@context/core/pdf-match";
import type { LocalPdf, Sheet, Hit } from "./model";

const resource = (path: string) => new URL(path, document.baseURI).href;
GlobalWorkerOptions.workerSrc = resource("pdf/build/pdf.worker.min.mjs");

async function open<T>(
  file: File,
  run: (pdf: import("pdfjs-dist").PDFDocumentProxy) => Promise<T>,
  signal = new AbortController().signal,
) {
  signal.throwIfAborted();
  const task = getDocument({
    data: await bounded(file.arrayBuffer(), signal, openLimit, "Чтение файла"),
    cMapUrl: resource("pdf/cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: resource("pdf/standard_fonts/"),
    wasmUrl: resource("pdf/wasm/"),
    iccUrl: resource("pdf/iccs/"),
    maxImageSize: 16000000,
  });
  try {
    const pdf = await bounded(task.promise, signal, openLimit, "Открытие PDF");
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
  const ctx = canvas.getContext("2d")!;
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
  const ops = await page.getOperatorList();
  return ops.fnArray.some((op, i) => {
    const args = ops.argsArray[i];
    if (op === OPS.paintImageXObject) return args[1] * args[2] >= 250000;
    if (op === OPS.paintInlineImageXObject) return args[0].width * args[0].height >= 250000;
    return false;
  });
}

export async function ingest(
  file: File,
  report: (value: string) => void,
  signal: AbortSignal,
): Promise<LocalPdf> {
  checkSize(file.size);
  let worker: Worker | undefined;
  let stopped = false;
  let stage = "";
  const progress = (value: string) => {
    if (!stopped && !signal.aborted) report(value);
  };
  async function start() {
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
        if (status === "recognizing text") progress(stage + " · " + Math.round(value * 100) + "%");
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
          const pages = await pageQueue<Sheet>(pdf.numPages, signal, async (n) => {
            const position = n + " / " + pdf.numPages;
            progress("Чтение · " + position);
            const page = await pdf.getPage(n);
            let released = false;
            try {
              const { items } = await page.getTextContent();
              const text = items
                .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : ""))
                .join("")
                .trim();
              if (!(await needsOcr(page, text))) return { text };
              if (stopped || signal.aborted) throw new DOMException("Отменено", "AbortError");
              stage = "Распознавание · " + position;
              progress(stage);
              const engine = worker ?? (await start());
              let { canvas } = await raster(page);
              try {
                if (stopped || signal.aborted) throw new DOMException("Отменено", "AbortError");
                let table = false;
                if (scanGrid(canvas, false)) {
                  canvas.width = canvas.height = 0;
                  ({ canvas } = await raster(page, tableScale));
                  if (stopped || signal.aborted) throw new DOMException("Отменено", "AbortError");
                  table = scanGrid(canvas, true);
                }
                released = page.cleanup();
                const { blob, width, height } = await encodeScan(canvas);
                if (stopped || signal.aborted) throw new DOMException("Отменено", "AbortError");
                const { data } = await engine.recognize(blob, {}, { blocks: true });
                const sheet = recognizedPage(data.blocks ?? [], width, height, table);
                return sheet.text ? sheet : { text };
              } finally {
                if (canvas.width) canvas.width = canvas.height = 0;
              }
            } finally {
              if (!released) page.cleanup();
            }
          });
          if (!pages.some((page) => page.text))
            throw new PdfIssue("Не удалось распознать текст в PDF. Проверьте качество скана.");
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
    if (error instanceof Error && error.name === "PasswordException")
      throw new PdfIssue("PDF защищён паролем. Выберите файл без защиты.");
    if (error instanceof Error && error.name === "InvalidPDFException")
      throw new PdfIssue("PDF повреждён или имеет неверный формат.");
    throw new PdfIssue("Не удалось прочитать PDF. Проверьте файл и повторите попытку.");
  }
}

export async function renderPage(doc: LocalPdf, n: number, hit: Hit | null) {
  return open(doc.file, async (pdf) => {
    const page = await pdf.getPage(n);
    const { canvas, viewport } = await raster(page);
    const sheet = document.createElement("div");
    sheet.style.position = "relative";
    sheet.style.width = canvas.width + "px";
    sheet.style.transformOrigin = "top left";
    const overlay = document.createElement("div");
    overlay.className = "pdf-text";
    overlay.style.setProperty("--total-scale-factor", String(viewport.scale));
    sheet.append(canvas, overlay);
    const { layer } = doc.pages[n - 1];
    const text = layer
      ? makeOcrLayer(overlay, layer, 0, canvas.width, canvas.height)
      : new TextLayer({ container: overlay, viewport, textContentSource: await page.getTextContent() });
    if (text instanceof TextLayer) await text.render();
    if (hit?.page === n) {
      const ranges = pdfMatch(text.textContentItemsStr, hit.quote);
      if (!ranges.length) throw Error("Не удалось однозначно выделить цитату");
      for (const { index, from, to } of ranges) {
        const span = text.textDivs[index];
        const value = text.textContentItemsStr[index];
        const mark = document.createElement("mark");
        mark.textContent = value.slice(from, to);
        span.replaceChildren(value.slice(0, from), mark, value.slice(to));
      }
    }
    return sheet;
  });
}
