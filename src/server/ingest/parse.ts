import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { cleanText } from "./clean";
import type { DocumentKind } from "./detect";
import type { ChunkPage } from "./chunk";

export async function parseDocument(bytes: Uint8Array, kind: DocumentKind): Promise<ChunkPage[]> {
  if (kind === "pdf") {
    const pdf = await getDocumentProxy(bytes);
    const extracted = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(extracted.text) ? extracted.text : [extracted.text];
    return pages.map((text, index) => ({ page: index + 1, text: cleanText(text) })).filter((page) => page.text);
  }

  if (kind === "docx") {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    const text = cleanText(result.value);
    return text ? [{ page: null, text }] : [];
  }

  const text = cleanText(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  return text ? [{ page: null, text }] : [];
}
