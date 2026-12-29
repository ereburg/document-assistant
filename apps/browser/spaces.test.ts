import { test, expect } from "bun:test";
import { exportCopy, importCopy } from "./backup";
import { chatSpace, initialSelection, references, resetExamples, scopeFor } from "./spaces";
import type { Chat, Library } from "./model";

const text = "Квитанция за март";
const file = new File(["%PDF-1.7"], "Квитанция.pdf", { type: "application/pdf" });
const pages = [{ text }];
const hit = { page: 1, quote: text, score: 1 };
const mine = { id: "local", hit };
const demo = { id: "receipt", hit };
const question = "За какой месяц?";
const mixed: Chat = {
  id: "old",
  scope: demo.id,
  updated: 1,
  turns: [
    { question, source: demo, additionalSources: [mine] },
    { question, choices: [demo, mine] },
    { question, source: demo },
    { question, searchedIn: mine.id },
  ],
};
const noMatch: Chat = { id: "blank", space: "examples", updated: 2, turns: [{ question }] };
const data: Library = {
  revision: 0,
  documents: [
    { id: demo.id, prompt: question, file, pages },
    { id: mine.id, file, pages },
  ],
  chats: [mixed, noMatch],
};
const prefs = { active: mixed.id, dark: true, collapsed: false };

test("старая история определяется по всем ссылкам, а не по имени или первому ответу", async () => {
  const copy = await importCopy(await exportCopy(data, prefs));
  expect(initialSelection(copy.data, copy.preferences)).toEqual({ space: "personal", chat: mixed });
  expect(scopeFor(mixed)).toBe("");
  expect(references(mixed).size).toBe(2);
  expect(chatSpace({ ...mixed, scope: undefined, turns: [{ question, choices: [demo, demo] }] })).toBe(
    "examples",
  );
  expect(chatSpace({ ...mixed, turns: [{ question, searchedIn: demo.id }] })).toBe("examples");
  expect(chatSpace(copy.data.chats[1])).toBe("examples");
  expect(initialSelection(copy.data, { ...prefs, active: "", space: "examples" })).toEqual({
    space: "examples",
    chat: undefined,
  });
});

test("сброс сохраняет личные ссылки из старых обзоров и вариантов, копия восстанавливается", async () => {
  const reset = resetExamples(data);
  expect(reset.documents).toEqual([data.documents[1]]);
  expect(reset.chats.length).toBe(1);
  expect(reset.chats[0].turns.map((t) => t.source)).toEqual([mine, mine, undefined]);
  expect(reset.chats[0].turns.at(-1)?.searchedIn).toBe(mine.id);
  expect(reset.chats[0].scope).toBeUndefined();
  expect(resetExamples(reset)).toEqual(reset);
  const restored = await importCopy(await exportCopy(reset, { ...prefs, space: "personal" }));
  expect(restored.data.chats).toEqual(reset.chats);
  expect([...references(restored.data.chats[0])]).toEqual(["personal"]);
  expect(data.chats[0].turns.length).toBe(4);
});
test("новые диалоги не могут ссылаться на другую группу даже через невыбранную цитату", async () => {
  await expect(
    exportCopy(
      {
        ...data,
        chats: [
          {
            ...mixed,
            space: "personal",
            scope: undefined,
            turns: [{ question, source: mine, choices: [mine, demo] }],
          },
        ],
      },
      prefs,
    ),
  ).rejects.toThrow();
});
