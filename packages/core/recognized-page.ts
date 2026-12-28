import type { Block } from "tesseract.js";
import type { OcrLayer } from "./ocr";
import { cleanText } from "./clean";

export function recognizedPage(blocks: Block[], width: number, height: number, preserveRows = false) {
  const words: OcrLayer["words"] = [];
  const paragraphs: string[] = [];
  for (const block of blocks) {
    for (const paragraph of block.paragraphs) {
      const tokens: string[] = [];
      for (const line of paragraph.lines) {
        for (const word of line.words) {
          const text = word.text.trim();
          const { x0, y0, x1, y1 } = word.bbox;
          if (!text || x1 <= x0 || y1 <= y0) continue;
          tokens.push(text);
          words.push([text, x0, y0, x1 - x0, y1 - y0]);
        }
        if (preserveRows && tokens.length) {
          paragraphs.push(tokens.join(" "));
          tokens.length = 0;
        }
      }
      if (tokens.length) paragraphs.push(tokens.join(" "));
    }
  }
  return { text: cleanText(paragraphs.join("\n\n")), layer: { width, height, words } };
}
