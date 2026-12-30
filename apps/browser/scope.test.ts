import { test, expect } from "bun:test";
import { withoutDocument, selectChoice, type Chat, type DocumentItem } from "./model";
import { selected, matches, restrict, fileLabels } from "./scope";
const choices = ["x", "y"].map((id) => ({ id, hit: { quote: "Выдержка", page: 1, score: 1 } }));
const chat: Chat = {
  id: "old",
  scopeIds: ["x", "y"],
  turns: [{ question: "Первый" }, { question: "Второй", choices, searchedIds: ["x", "y"] }],
  updated: 1,
};
const files: DocumentItem[] = ["x", "y"].map((id) => ({
  id,
  file: new File([], "Счёт.pdf"),
  pages: [{ text: "Выдержка" }],
}));
test("Область старого чата и отмена уточнения учитывают id", () => {
  expect(matches({ ...chat, scope: "y", scopeIds: undefined }, ["y"])).toBe(true);
  expect(matches(chat, ["y", "x"])).toBe(true);
  expect(fileLabels(files)).toEqual(["Счёт.pdf · 1 стр. · №1", "Счёт.pdf · 1 стр. · №2"]);
  const choice = selectChoice(chat, 1, choices[1]);
  expect(selected(choice).ids).toEqual(["y"]);
  expect(selected(selectChoice(choice, 1)).ids).toEqual(["x", "y"]);
});
test("Явный выбор оставшегося источника подтверждает область после удаления", () => {
  const prior = {
    ...chat,
    scopeIds: ["x", "y", "z"],
    turns: [{ question: "Уточнить", choices, searchedIds: ["x", "y", "z"] }],
  };
  const [remaining] = withoutDocument({ documents: files, chats: [prior], revision: 0 }, "z").chats;
  expect(selected(remaining).review).toBe(true);
  expect(matches(selectChoice(remaining, 0, choices[1]), ["y"])).toBe(true);
});

test("Потеря одного или всех файлов требует явного выбора даже после перезагрузки", () => {
  const data = { documents: files, chats: [chat], revision: 0 };
  const first = withoutDocument(data, "x");
  const last = withoutDocument(first, "y");
  expect(selected(first.chats[0])).toEqual({ ids: ["y"], review: true });
  expect(selected(last.chats[0])).toEqual({ ids: [], review: true });
  expect(matches(last.chats[0], [])).toBe(false);
  expect(restrict(selected(chat), [files[1]])).toEqual({ ids: ["y"], review: true });
});
