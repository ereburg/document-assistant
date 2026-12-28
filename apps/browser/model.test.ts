import { expect, test } from "bun:test";
import { demoDocuments } from "@context/demo-data";
import { recognizedPage } from "@context/core/recognized-page";
import { ocrLayer } from "@context/core/ocr";
import { answer } from "./model";
test("пакеты используют один формат OCR и общий корпус без серверной инициализации", () => {
  const page = recognizedPage([], 600, 800);
  expect(ocrLayer.parse(page.layer)).toEqual({ width: 600, height: 800, words: [] });
  const docs = demoDocuments.filter((doc) => doc.kind === "md");
  expect(answer(docs, "Запись к врачу")?.quote).toContain("20:00");
});
const pages = [
  { text: "Памятка пациента" },
  { text: "Регистратура работает ежедневно. Запись открыта до 20:00." },
];
test("выбирает конкретную цитату и страницу", () => {
  expect(answer(pages, "До скольки открыта запись?")).toEqual({
    page: 2,
    score: 2,
    quote: "Запись открыта до 20:00.",
  });
});
test("нет совпадения или координаты неоднозначны", () => {
  expect(answer(pages, "Какой телефон?")).toBeNull();
  expect(answer([{ text: "Запись открыта. Запись открыта." }], "запись")).toBeNull();
  expect(answer(pages, "где и до")).toBeNull();
});

import { empty, questionFor, withoutDocument, type DocumentItem } from "./model";
test("сохраняет принадлежность цитаты и удаляет только связанные ответы", () => {
  const files: DocumentItem[] = ["Запись доступна.", "Запись открыта ежедневно."].map((text, index) => ({
    id: String(index),
    file: new File([], "Клиника.pdf"),
    pages: [{ text }],
  }));
  const best = questionFor(files, "Запись открыта?");
  expect(best.source?.id).toBe("1");
  const scoped = questionFor(files.slice(0, 1), "Запись доступна?");
  const data = {
    ...empty,
    documents: files,
    chats: [
      { id: "a", updated: 0, turns: [best, scoped] },
      { id: "b", updated: 1, turns: [best] },
    ],
  };
  const next = withoutDocument(data, "1");
  expect(next.documents.map((d) => d.id)).toEqual(["0"]);
  expect(next.chats.map((c) => c.turns)).toEqual([[scoped]]);
  expect(data.chats).toHaveLength(2);
});
