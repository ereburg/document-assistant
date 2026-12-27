import type { z } from "zod";
import type { documentDetail } from "./contracts";

export type ReaderData = z.infer<typeof documentDetail>;

export function paginate({ document, chunks }: ReaderData) {
  const numbered = document.originalPdf || chunks.some((chunk) => chunk.page != null);
  const pages = new Map<number, ReaderData["chunks"]>();
  let count = numbered ? (document.pageCount ?? 0) : chunks.length;
  const positions = new Map<string, number>();
  const outline = [];
  for (const [index, chunk] of chunks.entries()) {
    const number = numbered ? (chunk.page ?? 1) : index + 1;
    positions.set(chunk.id, number);
    count = Math.max(count, number);
    const group = pages.get(number) ?? [];
    if (!group.length || (chunk.heading && chunk.heading !== group.at(-1)?.heading)) {
      const label = chunk.heading || (numbered ? "Страница " : "Фрагмент ") + number;
      outline.push({ label, number, id: chunk.id });
    }
    group.push(chunk);
    pages.set(number, group);
  }
  return { numbered, pages, count, outline, positions };
}

export function matchRange(text: string, query: string) {
  const clean = query.trim().toLowerCase();
  if (!clean) return;
  const index = text.toLowerCase().indexOf(clean);
  if (index >= 0) return [index, index + clean.length] as const;
}

// Keep punctuation in times and decimal numbers inside the sentence.
export function sentenceRange(text: string, start: number, length: number) {
  const before = text.slice(0, start);
  const boundary = /(?:[.!?…](?=\s)|\n)\s*/gu;
  let left = 0;
  for (const match of before.matchAll(boundary)) left = match.index + match[0].length;
  const end = start + length;
  const after = text.slice(end).search(/[.!?…](?=\s|$)|\n/u);
  return [left, after < 0 ? text.length : end + after + 1] as const;
}

type Range = readonly [number, number];

export function citationFragment(id: string, range?: Range) {
  return "chunk-" + encodeURIComponent(id) + (range ? ":" + range.join(":") : "");
}

export function readCitation(chunks: ReaderData["chunks"], fragment: string) {
  const [key, from, to, ...extra] = fragment.split(":");
  const linked = chunks.find((c) => key === citationFragment(c.id));
  if (
    !linked ||
    extra.length ||
    !/^\d+$/.test(from) ||
    !/^\d+$/.test(to) ||
    +from >= +to ||
    +to > linked.content.length
  )
    return { linked };
  return { linked, excerpt: [+from, +to] as const };
}

// A citation belongs to one page, even when adjacent pages repeat the same text.
export function pageHighlight(position: number, anchor: number | undefined, content?: string, range?: Range) {
  return position === anchor && content ? { context: content, range } : {};
}
