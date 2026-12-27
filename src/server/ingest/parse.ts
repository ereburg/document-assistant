import "server-only";

import { extractText, getDocumentProxy } from "unpdf";
import { recognizeScans, type OcrProgress } from "./ocr";
import { cleanText } from "./clean";
import { docxToText } from "./docx-text";
import type { DocumentKind } from "./detect";
import type { ChunkPage } from "./chunk";

const maxPdfPages = 40;
const maxExtractedChars = 400_000;

export class ExtractionLimitError extends Error {}

export function assertExtractedSize(pages: number, chars: number) {
  if (pages > maxPdfPages)
    throw new ExtractionLimitError("В файле слишком много страниц. Нужен документ до 40 страниц.");
  if (chars > maxExtractedChars)
    throw new ExtractionLimitError("В файле слишком много текста. Сократите документ и загрузите снова.");
}

export async function parseDocument(
  bytes: Uint8Array,
  kind: DocumentKind,
  progress?: OcrProgress,
  owner?: string,
): Promise<ChunkPage[]> {
  if (kind === "pdf") {
    const pdf = await getDocumentProxy(bytes);
    try {
      assertExtractedSize(pdf.numPages, 0);
      const pageNumbers = Array.from({ length: pdf.numPages }, (_, index) => index + 1);
      const extracted = await extractText(pdf, { mergePages: false, pages: pageNumbers });
      const pages = Array.isArray(extracted.text) ? extracted.text : [extracted.text];
      const cleaned = pages.map((text, index) => ({ page: index + 1, text: cleanText(text) }));
      await recognizeScans(pdf, cleaned, progress, owner);
      assertExtractedSize(
        pdf.numPages,
        cleaned.reduce((sum, page) => sum + page.text.length, 0),
      );
      return cleaned;
    } finally {
      await pdf.loadingTask.destroy();
    }
  }

  if (kind === "docx") {
    const text = await docxToText(bytes);
    return text ? [{ page: null, text }] : [];
  }

  const text = cleanText(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  assertExtractedSize(1, text.length);
  return text ? [{ page: null, text }] : [];
}
