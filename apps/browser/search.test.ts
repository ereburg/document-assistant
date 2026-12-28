import { test, expect } from "bun:test";
import { questionFor, withoutDocument, empty } from "./model";
import { buildSearch } from "./search";
const files = [
  "Первичный приём длится 30 минут. Запись открыта ежедневно.",
  "Терапевт, первичный приём — 2 400 ₽. Терапевт, повторный приём — 1 900 ₽.",
].map((text, i) => ({ id: String(i), pages: [{ text }], file: new File([text], "file.pdf") }));
test("словоформы, область и контекст последнего ответа", () => {
  const ask = buildSearch(files);
  expect(ask("Время записи?")[0]?.hit.quote).toContain("ежедневно");
  const question = "Сколько стоит первичный прием терапевта?";
  const first = questionFor(files, question);
  expect(first.source?.hit.quote).toContain("2 400");
  expect(ask(question, "0")).toEqual([]);
  expect(ask("Сколько стоит приём кардиолога?")).toEqual([]);
  expect(ask("А повторный?", undefined, first)[0]?.hit.quote).toContain("1 900");
  expect(ask("А телефон?", undefined, first)).toEqual([]);
  expect(ask("А повторный?", "0", first)).toEqual([]);
  expect(ask("Приём", "gone")).toEqual([]);
});
test("обзор сохраняет проверяемые цитаты, удаление обновляет индекс и историю", () => {
  const turn = questionFor(files, "О чём документы?");
  expect(turn.additionalSources?.[0].id).toBe("1");
  expect(questionFor(files, "Краткий обзор", "1").additionalSources?.[0].id).toBe("1");
  const data = withoutDocument(
    { ...empty, documents: files, chats: [{ id: "c", updated: 0, turns: [turn] }] },
    "1",
  );
  expect(data.chats).toEqual([]);
  expect(questionFor(data.documents, "Сколько стоит первичный приём?").source).toBeUndefined();
});
