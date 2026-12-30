import { expect, test, type Page } from "@playwright/test";
import { loginAsDemo } from "./login";

const input = (page: Page) => page.getByRole("textbox", { name: "Вопрос по документам" });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("Явный выбор · исчезновение одного из двух документов, отказ API и обрыв сети", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await loginAsDemo(page);
  const documents = ["Первый", "Второй", "Третий"].map((title) => ({
    id: crypto.randomUUID(),
    title,
    demo: true,
    status: "ready",
    mime: "text/markdown",
    error: null,
    createdAt: new Date().toISOString(),
    sizeBytes: 250,
    pageCount: null,
  }));
  const outgoing: string[][] = [];
  await page.route("**/api/documents", (r) =>
    r.fulfill({ json: { documents: outgoing.length ? documents.slice(1) : documents } }),
  );
  await page.route("**/api/chat", (r) => {
    const request = r.request().postDataJSON();
    expect(request.previousId).toBeNull();
    expect(request.turn.space).toBe("examples");
    outgoing.push(request.turn.documentIds);
    if (outgoing.length === 1)
      return r.fulfill({
        status: 400,
        json: { error: { code: "selection_unavailable", message: "Выберите документы заново." } },
      });
    return r.abort("failed");
  });
  const scope = page.getByRole("button", { name: /Выбрать документы/ });
  await scope.click();
  const dialog = page.getByRole("dialog", { name: "Область поиска" });
  await dialog.getByRole("checkbox", { name: "Первый" }).check();
  await dialog.getByRole("checkbox", { name: "Второй" }).check();
  await button(page, "Применить").click();
  const field = input(page);
  await field.fill("Оставить вопрос");
  await field.press("Enter");
  await expect(page.getByText("Выберите документы заново.", { exact: false })).toBeVisible();
  await expect(field).toHaveValue("Оставить вопрос");
  await scope.click();
  await expect(button(page, "Применить")).toBeDisabled();
  await button(page, "Оставить доступные").click();
  await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await button(page, "Применить").click();
  await field.press("Enter");
  await expect(page.getByText(/Соединение прервалось/)).toBeVisible();
  await expect(field).toHaveValue("Оставить вопрос");
  await scope.click();
  await dialog.getByRole("checkbox", { name: "Второй" }).uncheck();
  await expect(button(page, "Применить")).toBeDisabled();
  await button(page, "Весь раздел").click();
  await expect(button(page, "Применить")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(scope).toContainText(/Выбрано *1/);
  expect(outgoing).toEqual([[documents[0].id, documents[1].id], [documents[1].id]]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("Источник из старой вкладки · повтор только при временном сбое, запрет подмены", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login");
  await button(page, "Открыть пример").click();
  const source = page.locator(".quote-card").first();
  await expect(source).toContainText("214");
  let reads = 0;
  await page.route("**/api/documents/*", async (r) => {
    if (++reads === 1) return r.fulfill({ status: 503 });
    if (reads === 2) return r.fulfill({ status: 404 });
    const response = await r.fetch();
    const data = await response.json();
    data.document.id = crypto.randomUUID();
    data.chunks[0].content = "Другая версия";
    return r.fulfill({ json: data });
  });
  await source.click();
  await page.getByRole("button", { name: /Не удалось получить весь документ.*Повторить/ }).click();
  const missing = page.getByText(/Источник .* больше недоступен/);
  await expect(missing).toBeVisible();
  await expect(page.getByRole("link", { name: /Открыть в документе/ })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Не удалось получить весь документ.*Повторить/ }),
  ).toHaveCount(0);
  await button(page, "Вернуться к ответу").click();
  await expect(source).toBeFocused();
  await source.click();
  await expect.poll(() => reads).toBe(3);
  await expect(missing).toBeVisible();
  await expect(page.getByText("Другая версия")).toHaveCount(0);
  await expect(page.locator(".pdf-view")).toHaveCount(0);
  await button(page, "Вернуться к ответу").click();
  await expect(source).toContainText("214");
});

test("Черновики одноимённых диалогов разделены по id и переживают переход в библиотеку", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const rows = ["first", "second"].map((id) => ({
    id,
    title: "Одинаковая тема",
    updatedAt: new Date().toISOString(),
  }));
  await page.route("**/api/chats?space=examples", (r) => r.fulfill({ json: rows }));
  for (const row of rows)
    await page.route("**/api/chats/" + row.id, (r) =>
      r.fulfill({
        json: {
          ...row,
          space: "examples",
          messages: [
            { role: "user", id: "q", parts: [{ type: "text", text: row.title }] },
            { role: "assistant", id: "a", parts: [{ type: "text", text: "Ответ " + row.id }] },
          ],
        },
      }),
    );
  await loginAsDemo(page);
  const item = button(page, "Одинаковая тема");
  await item.first().click();
  const field = input(page);
  await expect(page.getByText("Ответ first")).toBeVisible();
  await field.fill("Только первый");
  await item.nth(1).click();
  await expect(page.getByText("Ответ second")).toBeVisible();
  await expect(field).toHaveValue("");
  await field.fill("Только второй");
  await item.first().click();
  await expect(field).toHaveValue("Только первый");
  await page.getByRole("link", { name: "Документы", exact: true }).click();
  await expect(page).toHaveURL(/documents$/);
  await page.getByRole("link", { name: "Контекст · Чат", exact: true }).click();
  await expect(field).toHaveValue("Только первый");
  await item.nth(1).click();
  await expect(field).toHaveValue("Только второй");
  await page.reload();
  await expect(field).toHaveValue("");
});

test("Выход при медленном ответе очищает вторую вкладку и не восстанавливает черновики", async ({
  page,
  context,
}) => {
  await loginAsDemo(page);
  const other = await context.newPage();
  await other.goto("/chat");
  let complete!: () => void;
  const gate = new Promise<void>((resolve) => {
    complete = resolve;
  });
  await page.route("**/api/chat", async (r) => {
    await gate;
    await r.fulfill({ status: 503 }).catch(() => {});
  });
  const request = page.waitForRequest("**/api/chat");
  await input(page).fill("Отправленный вопрос");
  await input(page).press("Enter");
  expect((await request).headers()["x-workspace-owner"]).toBeTruthy();
  await input(page).fill("Текст из завершённой сессии");
  try {
    await other.getByRole("button", { name: /Демо · 24 ч/ }).click();
    await button(other, "Выйти из демо").click();
    await other
      .getByRole("dialog", { name: "Выйти из демо?" })
      .getByRole("button", { name: "Выйти из демо" })
      .click();
    await expect(page).toHaveURL(/login\?ended=1/);
  } finally {
    complete();
  }
  await expect(input(page)).toHaveCount(0);
  await loginAsDemo(page);
  await expect(input(page)).toHaveValue("");
  expect(await page.evaluate(() => sessionStorage.getItem("da-active-conversation"))).toBeNull();
});

test("Устаревшая вкладка не может поставить вопрос в чужую сессию", async ({ request }) => {
  expect((await request.post("/api/auth/demo")).ok()).toBe(true);
  const result = await request.post("/api/chat", {
    headers: { "x-workspace-owner": crypto.randomUUID() },
    data: {
      id: crypto.randomUUID(),
      previousId: null,
      provider: "demo",
      turn: { type: "question", id: crypto.randomUUID(), space: "examples", text: "Проверка" },
    },
  });
  expect(result.status()).toBe(403);
  expect((await result.json()).error.code).toBe("workspace_changed");
  expect((await (await request.get("/api/chats")).json()).chats).toEqual([]);
});

test("Обрыв посередине ответа · ручной повтор без ссылки на несохранённый фрагмент", async ({ page }) => {
  await loginAsDemo(page);
  const parents: (string | null)[] = [];
  await page.route("**/api/chat", (route) => {
    parents.push(route.request().postDataJSON().previousId);
    if (parents.length > 1) return route.abort();
    const parts = [
      { type: "start", messageId: "partial" },
      { type: "text-start", id: "a" },
      { type: "text-delta", id: "a", delta: "Незавершённый ответ" },
      { type: "error", errorText: "Network error" },
    ];
    return route.fulfill({
      contentType: "text/event-stream",
      body: parts.map((p) => "data: " + JSON.stringify(p) + "\n\n").join("") + "data: [DONE]\n\n",
    });
  });
  const field = input(page);
  await field.fill("Исходный вопрос");
  await field.press("Enter");
  await expect(page.getByText(/Соединение прервалось/)).toBeVisible();
  await expect(field).toHaveValue("Исходный вопрос");
  await expect(page.getByText("Незавершённый ответ")).toHaveCount(0);
  expect(parents).toEqual([null]);
  await field.press("Enter");
  await expect.poll(() => parents).toEqual([null, null]);
});
