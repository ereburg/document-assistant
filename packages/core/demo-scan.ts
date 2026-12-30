import type { OcrLayer } from "./ocr";

// For page 2 of the bundled patient handout ONLY (scripts/demo-scan.ts).
// The circular logo is centred at (433,715) on a 600 × 800 page. Tesseract
// reads different combinations of fragments inside it on different devices.
export function handoutLayer(layer: OcrLayer): OcrLayer {
  const words: OcrLayer["words"] = [];
  for (const word of layer.words) {
    const [label, x, y, w, h] = word;
    const cx = ((x + w / 2) * 600) / layer.width,
      cy = ((y + h / 2) * 800) / layer.height;
    if (Math.hypot(cx - 433, cy - 715) <= 49) continue;
    if (
      cx < 100 &&
      ((Math.abs(cy - 307) < 12 && /^[оОoO]1[.]$/u.test(label)) ||
        (Math.abs(cy - 471) < 12 && /^[оОoO]2[.]$/u.test(label)))
    ) {
      words.push(["0" + label.slice(1), x, y, w, h]);
    } else words.push(word);
  }
  return { ...layer, words };
}

export function handoutPage(layer: OcrLayer) {
  const corrected = handoutLayer(layer);
  // Keep the two numbered headings and footer distinct from the body.
  const text = corrected.words
    .map(
      ([word], i) =>
        (i === 0 ? "" : word === "01." || word === "02." || word === "Клиника" ? "\n\n" : " ") + word,
    )
    .join("");
  return { text, layer: corrected };
}
