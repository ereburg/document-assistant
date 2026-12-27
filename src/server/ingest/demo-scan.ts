import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { OcrLayer } from "@/entities/document";
import type { OcrProgress } from "./ocr";

// Cached output of scripts/demo-scan.ts, only for the bundled immutable PDF.
export async function readDemoScan(bytes: Uint8Array, progress?: OcrProgress) {
  const data = JSON.parse(await readFile(path.join(process.cwd(), "eval/demo/results.json"), "utf8")) as {
    sha256: string;
    pages: { page: number; text: string }[];
    layer: OcrLayer;
  };
  if (createHash("sha256").update(bytes).digest("hex") !== data.sha256)
    throw Error("Demo PDF and OCR cache differ");
  await progress?.(2, data.pages.length, data.layer);
  return data.pages;
}
