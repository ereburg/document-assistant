export type DocumentKind = "pdf" | "docx" | "md";

const MIME: Record<DocumentKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown",
};

function startsWith(bytes: Uint8Array, signature: number[]) {
  return signature.every((byte, index) => bytes[index] === byte);
}

function includesAscii(bytes: Uint8Array, needle: string) {
  const source = Buffer.from(bytes).toString("latin1");
  return source.includes(needle);
}

export function detectDocumentKind(
  bytes: Uint8Array,
  filename: string,
): { kind: DocumentKind; mime: string } | null {
  if (bytes.byteLength === 0) return null;
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return { kind: "pdf", mime: MIME.pdf };
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && includesAscii(bytes, "word/document.xml")) {
    return { kind: "docx", mime: MIME.docx };
  }
  const looksLikeMarkdown = /\.(md|markdown)$/i.test(filename);
  if (!looksLikeMarkdown) return null;
  const sample = bytes.subarray(0, Math.min(bytes.byteLength, 8192));
  if (sample.includes(0)) return null;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(sample, { stream: sample.length < bytes.length });
  } catch {
    return null;
  }
  return { kind: "md", mime: MIME.md };
}
