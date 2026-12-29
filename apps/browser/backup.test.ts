import { expect, test } from "bun:test";
import { exportCopy, importCopy } from "./backup";
import { message } from "./storage";
const text = "Запись открыта до 20:00.";
const original = new File(["%PDF-1.7\n..."], "Пример.pdf", { type: "application/pdf" });
const data = {
  revision: 12,
  documents: [
    {
      id: "pdf",
      file: original,
      pages: [
        {
          text,
          layer: {
            width: 50,
            height: 80,
            words: [["Запись", 0, 1, 25, 10] as [string, number, number, number, number]],
          },
        },
      ],
    },
  ],
  chats: [
    {
      id: "chat",
      scope: "pdf",
      updated: 123,
      turns: [{ question: "Запись?", source: { id: "pdf", hit: { page: 1, quote: text, score: 1 } } }],
    },
  ],
};
const prefs = { active: "chat", dark: true, collapsed: false };
test("копия переносит байты, слои, диалоги и настройки без чужой ревизии", async () => {
  const restored = await importCopy(await exportCopy(data, prefs));
  expect(restored.preferences).toEqual(prefs);
  expect(restored.data.chats).toEqual(data.chats);
  expect(restored.data.documents[0].pages).toEqual(data.documents[0].pages);
  expect(await restored.data.documents[0].file.text()).toEqual(await original.text());
  expect(restored.data.revision).toBe(0);
});
test("обрыв, лишние данные и порча содержимого отклоняются", async () => {
  const copy = await exportCopy(data, prefs);
  for (const broken of [
    new Blob(["{}"]),
    copy.slice(0, -1),
    new Blob([copy, "!"]),
    new Blob([copy.slice(0, -1), "X"]),
    new Blob([copy.slice(0, 51), "X", copy.slice(52)]),
  ]) {
    await expect(importCopy(broken)).rejects.toThrow();
  }
});
test("не создаёт копию с дубликатами и битыми ссылками на источники", async () => {
  for (const documents of [
    [],
    [...data.documents, ...data.documents],
    [{ ...data.documents[0], pages: [{ text: "Другая строка" }] }],
  ]) {
    await expect(exportCopy({ ...data, documents }, prefs)).rejects.toThrow();
  }
});
test("ошибка квоты не маскируется как ошибка PDF", () => {
  expect(message(new DOMException("", "QuotaExceededError"))).toContain("Недостаточно места");
});
test("проверяет каждую ссылку в обзоре", async () => {
  const source = data.chats[0].turns[0].source;
  const overview = {
    ...data,
    chats: [{ ...data.chats[0], turns: [{ question: "Обзор", source, additionalSources: [{ ...source }] }] }],
  };
  expect((await importCopy(await exportCopy(overview, prefs))).data.chats).toEqual(overview.chats);
  overview.chats[0].turns[0].additionalSources[0].id = "unknown";
  await expect(exportCopy(overview, prefs)).rejects.toThrow();
});

test("варианты сохраняются вместе с выбором, проверяются все страницы", async () => {
  const choice = data.chats[0].turns[0].source;
  const alternative = { ...choice, hit: { ...choice.hit, page: 2, quote: "Другая строка." } };
  const chat = {
    ...data.chats[0],
    turns: [{ question: "Запись?", choices: [choice, alternative], source: choice, searchedIn: "pdf" }],
  };
  const backup = { ...data, chats: [chat] };
  await expect(exportCopy(backup, prefs)).rejects.toThrow();
  const valid = {
    ...backup,
    documents: [
      { ...data.documents[0], pages: [...data.documents[0].pages, { text: alternative.hit.quote }] },
    ],
  };
  expect((await importCopy(await exportCopy(valid, prefs))).data.chats).toEqual([chat]);
});
