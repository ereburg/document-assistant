import "server-only";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectPages, renderPageAsImage, type getDocumentProxy } from "unpdf";
import type { Worker, Block } from "tesseract.js";
import type { OcrLayer } from "@/entities/document/model/ocr";
import { createOcrCache } from "./ocr-worker";
import { cleanText } from "./clean";

type Pdf = Awaited<ReturnType<typeof getDocumentProxy>>;
export type OcrProgress = (page: number, count: number, layer?: OcrLayer) => Promise<void>;

async function startWorker() {
  const { default: Tesseract } = await import("tesseract.js");
  // Tesseract needs both language files in the same directory.
  const langPath = await mkdtemp(join(tmpdir(), "context-ocr-"));
  try {
    for (const code of ["rus", "eng"]) {
      const file = code + ".traineddata.gz";
      await copyFile(
        join(process.cwd(), "node_modules", "@tesseract.js-data", code, "4.0.0_best_int", file),
        join(langPath, file),
      );
    }
    return await Tesseract.createWorker("rus+eng", Tesseract.OEM.LSTM_ONLY, {
      langPath,
      cacheMethod: "none",
      errorHandler: () => {},
    });
  } finally {
    await rm(langPath, { force: true, recursive: true });
  }
}

export function recognizedPage(blocks: Block[], width: number, height: number) {
  const words: OcrLayer["words"] = [];
  const paragraphs: string[] = [];
  for (const block of blocks) {
    for (const paragraph of block.paragraphs) {
      const tokens: string[] = [];
      for (const line of paragraph.lines) {
        for (const word of line.words) {
          const text = word.text.trim();
          const { x0, y0, x1, y1 } = word.bbox;
          if (!text || x1 <= x0 || y1 <= y0) continue;
          tokens.push(text);
          words.push([text, x0, y0, x1 - x0, y1 - y0]);
        }
      }
      if (tokens.length) paragraphs.push(tokens.join(" "));
    }
  }
  return { text: cleanText(paragraphs.join("\n\n")), layer: { width, height, words } };
}

async function recognize(worker: Worker, png: Buffer) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("OCR page timeout")), 90000);
    });
    const { data } = await Promise.race([worker.recognize(png, {}, { blocks: true }), timeout]);
    return recognizedPage(data.blocks ?? [], png.readUInt32BE(16), png.readUInt32BE(20));
  } finally {
    clearTimeout(timer);
  }
}

const workers = createOcrCache(startWorker);

export async function recognizeScans(
  pdf: Pdf,
  pages: { page: number; text: string }[],
  progress?: OcrProgress,
  owner?: string,
) {
  let lease: Awaited<ReturnType<typeof workers.acquire>> | undefined;
  let success = false;
  try {
    for (const item of pages) {
      const length = item.text.replace(/\s/g, "").length;
      if (length >= 36) continue;
      const {
        pages: [stats],
      } = await inspectPages(pdf, { pages: [item.page] });
      // A scan can have a native page number or short running header.
      if (length && (stats.imageCoverage < 0.55 || stats.invisibleTextLength)) continue;
      await progress?.(item.page, pages.length);
      const page = await pdf.getPage(item.page);
      const viewport = page.getViewport({ scale: 1 });
      const scale = 2400 / Math.max(viewport.width, viewport.height);
      const image = await renderPageAsImage(pdf, item.page, {
        scale,
        maxCanvasPixels: 33554432,
        canvasImport: () => import("@napi-rs/canvas"),
      });
      page.cleanup();
      lease ??= await workers.acquire(owner);
      const { layer, text } = await recognize(lease.worker, Buffer.from(image));
      if (!/[\p{L}\p{N}]/u.test(text) || text.replace(/\s/g, "").length <= length) continue;
      item.text = text;
      await progress?.(item.page, pages.length, layer);
    }
    success = true;
  } finally {
    await lease?.release(success);
  }
}
