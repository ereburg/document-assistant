import { expect, it } from "bun:test";
import { documentList } from "./contracts";
import { ocrLayer, type OcrLayer } from "./ocr";
import { pending } from "./display";

it("validates the status independently of the rest of the upload and defaults legacy progress", () => {
  const row = {
    id: "d",
    title: "test.pdf",
    status: "queued",
    error: null,
    demo: false,
    createdAt: "2026-01-01",
    sizeBytes: 12,
    pageCount: null,
    mime: "application/pdf",
  };
  const result = documentList.parse({ documents: [row] });
  expect(result.documents[0]).toMatchObject({ processedChunks: 0, totalChunks: null });
  expect(pending(result.documents[0])).toBe(true);
  expect(pending({ ...result.documents[0], status: "ready" })).toBe(false);
  expect(documentList.safeParse({ documents: [{ ...row, status: "secret" }] }).success).toBe(false);
});

it("keeps the original OCR coordinates and rejects incomplete boxes", () => {
  const layer: OcrLayer = { width: 100, height: 140, words: [["цитата", 1, 2, 3, 4]] };
  expect(ocrLayer.parse(layer)).toEqual(layer);
  expect(ocrLayer.safeParse({ ...layer, words: [["цитата", 1, 2]] }).success).toBe(false);
});
