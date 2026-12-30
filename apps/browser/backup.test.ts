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

test("копия сохраняет названия одноимённых диалогов, выбор и требование его подтвердить", async () => {
  const documents = [...data.documents, { ...data.documents[0], id: "other" }];
  const scopeIds = ["pdf", "other"];
  const chats = [
    {
      ...data.chats[0],
      title: "Новый заголовок",
      scope: undefined,
      scopeIds,
      turns: [{ ...data.chats[0].turns[0], searchedIds: scopeIds }],
    },
    { ...data.chats[0], id: "second", scopeNeedsReview: true },
  ];
  const { data: restored } = await importCopy(await exportCopy({ ...data, documents, chats }, prefs));
  expect(restored.chats).toEqual(chats);
});

test("не расширяет повреждённый выбор до всей библиотеки", async () => {
  const documents = [
    ...data.documents,
    { ...data.documents[0], id: "other" },
    { ...data.documents[0], id: "third" },
    { ...data.documents[0], id: "scan", prompt: "Демо" },
  ];
  const chat = { ...data.chats[0], scope: undefined };
  for (const scopeIds of [[], ["pdf"], ["pdf", "pdf"], ["pdf", "missing"], ["pdf", "scan"]]) {
    await expect(exportCopy({ ...data, documents, chats: [{ ...chat, scopeIds }] }, prefs)).rejects.toThrow();
    await expect(
      exportCopy(
        { ...data, documents, chats: [{ ...chat, turns: [{ ...chat.turns[0], searchedIds: scopeIds }] }] },
        prefs,
      ),
    ).rejects.toThrow();
  }
  for (const entry of [
    { ...chat, title: " " },
    { ...data.chats[0], scopeIds: ["pdf", "other"] },
    { ...chat, turns: [{ ...chat.turns[0], searchedIds: ["other", "third"] }] },
    { ...chat, turns: [{ ...chat.turns[0], searchedIds: ["pdf", "other"], searchedIn: "pdf" }] },
  ])
    await expect(exportCopy({ ...data, documents, chats: [entry] }, prefs)).rejects.toThrow();
});

test("старый ответ по примеру не мешает сохранить новый выбор личных файлов", async () => {
  const source = data.chats[0].turns[0].source;
  const documents = [
    ...data.documents,
    { ...data.documents[0], id: "other" },
    { ...data.documents[0], id: "scan", prompt: "Демо" },
  ];
  const scopeIds = ["pdf", "other"];
  const chat = {
    ...data.chats[0],
    scope: undefined,
    scopeIds,
    turns: [
      { question: "Пример", source: { ...source, id: "scan" } },
      { question: "Уточнение", source, searchedIds: scopeIds },
    ],
  };
  const result = await importCopy(await exportCopy({ ...data, documents, chats: [chat] }, prefs));
  expect(result.data.chats[0].scopeIds).toEqual(scopeIds);
});
