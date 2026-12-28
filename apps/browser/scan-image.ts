import { PdfIssue } from "./processing";

// Tesseract.js encodes a canvas as PNG. Take the same lossless snapshot here
// so the backing store can be released before the worker decodes it.
export async function encodeScan(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const snapshot = new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new PdfIssue("Не удалось подготовить страницу для распознавания."));
    }, "image/png");
  });
  canvas.width = canvas.height = 0;
  return { blob: await snapshot, width, height };
}
