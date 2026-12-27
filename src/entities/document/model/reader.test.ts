import { expect, it } from "bun:test";
import { citationFragment, readCitation, pageHighlight, paginate, matchRange, sentenceRange } from "./reader";
import { documentDetail } from "./contracts";

const doc = documentDetail.parse({
  document: { id: "doc", title: "Правила", status: "ready", error: null, pageCount: 4 },
  chunks: ["Запись", "Запись", "Оплата", null].map((heading, idx) => ({
    idx,
    heading,
    content: "Текст",
    id: String(idx),
    tokenCount: 1,
    page: idx === 3 ? 3 : 1,
  })),
});

it("preserves PDF page numbers, blank pages and multiple sections on a page", () => {
  const { pages, count, outline } = paginate(doc);
  expect(count).toBe(4);
  expect(pages.get(1)).toHaveLength(3);
  expect(pages.has(2)).toBe(false);
  expect(outline.map((o) => o.label)).toEqual(["Запись", "Оплата", "Страница 3"]);
});

it("uses fragment order without PDF metadata and literal case-insensitive search", () => {
  const view = paginate({ ...doc, chunks: doc.chunks.slice(0, 2).map((c) => ({ ...c, page: null })) });
  expect(view.count).toBe(2);
  expect(view.pages.get(2)?.[0].id).toBe("1");
  expect(matchRange("Пункт [А]", " [а] ")).toEqual([6, 9]);
  expect(matchRange("Пункт [А]", ".*")).toBeUndefined();
});

it("highlights a sentence without splitting decimals or swallowing a second sentence", () => {
  const text = "Запись. Цена 12.50 руб. Далее.";
  expect(text.slice(...sentenceRange(text, text.indexOf("12"), 5))).toBe("Цена 12.50 руб.");
});

it("round-trips an encoded citation and ignores invalid offsets", () => {
  const chunk = { ...doc.chunks[0], id: "раздел:1" };
  const fragment = citationFragment(chunk.id, [1, 4]);
  expect(readCitation([chunk], fragment)).toEqual({ linked: chunk, excerpt: [1, 4] });
  for (const suffix of [":0:6", ":2:2", ":-1:1", ":1:3:4", ":1e0:2", ":1:"]) {
    expect(readCitation([chunk], citationFragment(chunk.id) + suffix)).toEqual({ linked: chunk });
  }
});

it("keeps a hit on its physical page when blank pages separate identical passages", () => {
  const { positions } = paginate(doc);
  expect(positions.get("2")).toBe(1);
  const anchor = positions.get("3")!;
  expect(anchor).toBe(3);
  expect(pageHighlight(1, anchor, "Текст", [1, 3])).toEqual({});
  expect(pageHighlight(3, anchor, "Текст", [1, 3])).toEqual({ context: "Текст", range: [1, 3] });
});
