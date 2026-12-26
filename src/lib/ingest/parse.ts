import { recognizeScans, type OcrProgress } from "./ocr";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { cleanText } from "./clean";
import type { DocumentKind } from "./detect";
import type { ChunkPage } from "./chunk";

export async function parseDocument(
  bytes: Uint8Array,
  kind: DocumentKind,
  progress?: OcrProgress,
): Promise<ChunkPage[]> {
  if (kind === "pdf") {
    const pdf = await getDocumentProxy(bytes);
    try {
      const extracted = await extractText(pdf, { mergePages: false });
      const pages = extracted.text.map((text, index) => ({ page: index + 1, text: cleanText(text) }));
      await recognizeScans(pdf, pages, progress);
      return pages;
    } finally {
      await pdf.loadingTask.destroy();
    }
  }

  if (kind === "docx") {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    const text = cleanText(result.value);
    return text ? [{ page: null, text }] : [];
  }

  const text = cleanText(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  return text ? [{ page: null, text }] : [];
}
