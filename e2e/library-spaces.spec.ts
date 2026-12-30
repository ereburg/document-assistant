import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const question = "Где получить результаты анализов?";
async function prepare(page: Page) {
  const api = page.request;
  expect((await api.post("/api/auth/demo")).ok()).toBe(true);
  const response = await api.post("/api/documents", {
    multipart: {
      file: {
        name: "Мой документ.md",
        mimeType: "text/markdown",
        buffer: Buffer.from("Результаты анализов выдают в кабинете 517 на пятом этаже."),
      },
    },
  });
  expect(response.ok()).toBe(true);
  const { id } = await response.json();
  await expect
    .poll(async () => (await (await api.get("/api/documents/" + id)).json()).document.status, {
      timeout: 25000,
    })
    .toBe("ready");
  const { documents } = await (await api.get("/api/documents")).json();
  const example = documents.find((d: { demo: boolean }) => d.demo);
  expect(example).toBeTruthy();
  return { id, example: example.id };
}
for (const width of [320, 1280]) {
  test("Примеры и личные файлы · ответ, история и перезагрузка " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light", reducedMotion: "reduce" });
    await prepare(page);
    await page.addInitScript(() => localStorage.setItem("da-llm-provider", "demo"));
    await page.goto("/chat");
    await page.getByRole("button", { name: /^Где получить результаты/ }).click();
    const answer = page.locator(".answer").last();
    await expect(answer).toContainText("214");
    await expect(answer).not.toContainText("517");
    await button(page, "К своим документам").click();
    const input = page.getByRole("textbox", { name: "Вопрос по документам" });
    await expect(input).toHaveValue("");
    await page.getByRole("button", { name: /Мои документы · Выбрать документы/ }).click();
    await expect(page.getByRole("checkbox")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await input.fill(question);
    await input.press("Enter");
    await expect(answer).toContainText("517");
    await expect(answer).not.toContainText("214");
    await expect(button(page, "Спросить")).toBeVisible();
    await page.reload();
    await expect(answer).toContainText("517");
    if (width < 1024) await button(page, "Открыть меню").click();
    await expect(button(page, question)).toHaveCount(1);
    await page.getByRole("link", { name: "Документы", exact: true }).click();
    const tab = (name: string) => page.getByRole("tab", { name });
    await expect(tab("Мои документы")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("list", { name: "Список документов" }).getByRole("listitem")).toHaveCount(1);
    await page.getByRole("searchbox").fill("Несуществующий");
    await tab("Мои документы").press("ArrowRight");
    await expect(tab("Примеры")).toBeFocused();
    await expect(page.getByRole("searchbox")).toHaveValue("");
    await expect(page.getByText("Мой документ.md")).toHaveCount(0);
    await expect(page.getByText("Памятка пациента", { exact: true })).toBeVisible();
    await page.reload();
    await expect(tab("Примеры")).toHaveAttribute("aria-selected", "true");
    if (width < 1024) await button(page, "Открыть меню").click();
    await button(page, question).click();
    await expect(answer).toContainText("214");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
test("Старая ссылка на пример сохраняет раздел при повторе после ошибки сети", async ({ page }) => {
  const { example } = await prepare(page);
  await page.route("**/api/documents", (route) => route.abort());
  await page.goto("/chat?document=" + example);
  await expect(page.getByText("Не удалось открыть диалог")).toBeVisible();
  await page.unroute("**/api/documents");
  await button(page, "Повторить").click();
  await expect(page.getByRole("button", { name: /Примеры · Выбрано 1 · Выбрать документы/ })).toBeVisible();
  await expect(page).toHaveURL(/\/chat$/);
});

test("API определяет раздел старого клиента по доступным файлам", async ({ page }) => {
  const { id, example } = await prepare(page);
  const ask = (chat: string, documentIds: string[]) =>
    page.request.post("/api/chat", {
      data: {
        id: chat,
        previousId: null,
        provider: "demo",
        turn: { type: "question", id: crypto.randomUUID(), documentIds, text: question },
      },
    });
  expect((await ask(crypto.randomUUID(), [id, example])).status()).toBe(400);
  for (const [file, space] of [
    [id, "personal"],
    [example, "examples"],
  ] as const) {
    const chat = crypto.randomUUID();
    const response = await ask(chat, [file]);
    expect(response.ok()).toBe(true);
    await response.text();
    const saved = await (await page.request.get("/api/chats/" + chat)).json();
    expect(saved.space).toBe(space);
  }
});

test("API отклоняет файл другого раздела и смену раздела в том же диалоге", async ({ page }) => {
  const { id, example } = await prepare(page);
  const chat = crypto.randomUUID();
  const ask = (space: string, documentIds?: string[], previousId: string | null = null) =>
    page.request.post("/api/chat", {
      data: {
        id: chat,
        previousId,
        provider: "demo",
        turn: { type: "question", id: crypto.randomUUID(), space, documentIds, text: question },
      },
    });
  for (const [space, ids] of [
    ["examples", [id]],
    ["personal", [example]],
    ["personal", [id, example]],
    ["personal", [crypto.randomUUID()]],
  ] as const) {
    const response = await ask(space, [...ids]);
    expect(response.status()).toBe(400);
    expect((await response.json()).error.code).toBe("selection_unavailable");
  }
  const response = await ask("personal");
  expect(response.ok()).toBe(true);
  await response.text();
  const saved = await (await page.request.get("/api/chats/" + chat)).json();
  expect(saved.space).toBe("personal");
  expect((await ask("examples", undefined, saved.messages.at(-1).id)).status()).toBe(409);
  for (const space of ["examples", "legacy", "personal"]) {
    const data = await (await page.request.get("/api/chats?space=" + space)).json();
    expect(data.chats).toHaveLength(space === "personal" ? 1 : 0);
  }
});

test("Раздельные черновики и архив без повторной отправки старого контекста", async ({ page }) => {
  expect((await page.request.post("/api/auth/demo")).ok()).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route("**/api/chats?space=legacy", (r) =>
    r.fulfill({
      json: { chats: [{ externalId: "old", title: "Старый вопрос", updatedAt: new Date().toISOString() }] },
    }),
  );
  await page.route("**/api/chats/old", (r) =>
    r.fulfill({
      json: {
        id: "old",
        space: "legacy",
        title: "Старый вопрос",
        messages: [
          { role: "user", id: "q", parts: [{ type: "text", text: "Старый вопрос" }] },
          { role: "assistant", id: "a", parts: [{ type: "text", text: "Ответ из старой библиотеки" }] },
        ],
      },
    }),
  );
  await page.goto("/chat");
  const input = page.getByRole("textbox", { name: "Вопрос по документам" });
  await input.fill("Только пример");
  await button(page, "Мои документы").click();
  await expect(input).toHaveValue("");
  await input.fill("Мой вопрос");
  await button(page, "Примеры").click();
  await expect(input).toHaveValue("Только пример");
  await button(page, "Мои документы").click();
  await expect(input).toHaveValue("Мой вопрос");
  await button(page, "Поиск по истории диалогов").click();
  await button(page, "Архив").click();
  await page.getByText("Старый вопрос", { exact: true }).click();
  await expect(page.getByText("Ответ из старой библиотеки")).toBeVisible();
  await expect(input).toHaveCount(0);
  await page.getByRole("main").getByRole("button", { name: "Мои документы" }).click();
  await expect(input).toBeVisible();
  await expect(page.getByText("Ответ из старой библиотеки")).toHaveCount(0);
});
