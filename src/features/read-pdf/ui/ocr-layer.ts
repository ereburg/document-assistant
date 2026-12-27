import type { OcrLayer } from "@/entities/chat-message/model/contracts";

// OCR sees the page with its PDF rotation already applied. Only rotate the
// overlay by the extra turn chosen by the reader, around the same origin.
export function makeOcrLayer(
  container: HTMLElement,
  layer: OcrLayer,
  rotation: number,
  w: number,
  h: number,
) {
  const width = rotation % 180 ? h : w;
  const height = rotation % 180 ? w : h;
  container.dataset.mainRotation = String(rotation);
  container.classList.add("ocr-layer");
  container.style.width = width + "px";
  container.style.height = height + "px";
  container.style.setProperty("--total-scale-factor", "1");
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = "100px Arial";
  const textDivs: HTMLElement[] = [];
  const textContentItemsStr: string[] = [];
  for (const [word, x, y, boxWidth, boxHeight] of layer.words) {
    const node = document.createElement("span");
    const fontHeight = (height * boxHeight) / layer.height;
    const advance = (ctx.measureText(word).width * fontHeight) / 100;
    node.style.left = (x / layer.width) * 100 + "%";
    node.style.top = (y / layer.height) * 100 + "%";
    node.style.setProperty("--font-height", fontHeight + "px");
    node.style.setProperty("--scale-x", String((width * boxWidth) / layer.width / (advance || 1)));
    node.textContent = word;
    container.append(node, document.createTextNode(" "));
    textDivs.push(node);
    textContentItemsStr.push(word);
  }
  return { textDivs, textContentItemsStr };
}
