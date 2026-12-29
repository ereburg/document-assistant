import type { OcrLayer } from "@context/core/ocr";
import { pdfMatch } from "@context/core/pdf-match";

export function highlight(ctx: CanvasRenderingContext2D) {
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = "#b1f578";
}

export function scanThumbnail(image: HTMLImageElement, layer: OcrLayer, quote: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 216;
  canvas.height = Math.round((canvas.width * image.naturalHeight) / image.naturalWidth);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / layer.width, canvas.height / layer.height);
  highlight(ctx);
  highlightScan(ctx, layer, quote);
  return canvas;
}

export function highlightScan(ctx: CanvasRenderingContext2D, layer: OcrLayer, quote: string) {
  for (const { index } of pdfMatch(
    layer.words.map(([word]) => word),
    quote,
  )) {
    const [, x, y, w, h] = layer.words[index];
    ctx.fillRect(x - h * 0.15, y - h * 0.2, w + h * 0.3, h * 1.4);
  }
}
