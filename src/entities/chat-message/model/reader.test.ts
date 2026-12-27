import { expect, it } from "bun:test";
import { paginate, matchRange, sentenceRange } from "./reader";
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
