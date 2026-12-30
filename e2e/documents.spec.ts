import { expect, test, type Page } from "@playwright/test";

const pdf = {
  id: "fe630dbb-bcd7-4aa3-815b-33f21ce80c64",
  title: "Тарифы_клиники_Северная_на_амбулаторные_исследования_январь_2027.pdf",
  sizeBytes: 143200,
  mime: "application/pdf",
  pageCount: 12,
  demo: false,
  createdAt: new Date().toISOString(),
  status: "embedding",
  processedChunks: 16,
  totalChunks: 40,
  error: null,
};
const md = { ...pdf, id: "demo", title: "Памятка.md", mime: "text/markdown", status: "ready", demo: false };

async function fits(page: Page) {
  expect(await page.getByRole("main").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
}

test("keyboard upload, long filename and confirmation", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 660 });
  let deletes = 0;
  await page.route("**/api/documents**", (route) => {
    if (route.request().method() === "DELETE") {
      expect(route.request().postDataJSON()).toEqual({ id: pdf.id });
      return route.fulfill({ status: ++deletes === 1 ? 503 : 200 });
    }
    return route.fulfill({ json: { documents: deletes === 2 ? [{ ...md, demo: true }] : [pdf, md] } });
  });
  // Enable Chromium file chooser interception before keyboard navigation.
  const chooser = page.waitForEvent("filechooser");
  await page.goto("/documents");
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
  const files = page.getByRole("list", { name: "Список документов" }).getByRole("listitem");
  const pdfRow = files.filter({ has: page.getByRole("link", { name: pdf.title }) });
  await expect(pdfRow.getByText("PDF", { exact: true })).toBeVisible();
  await expect(pdfRow.getByText(/12 стр\./)).toBeVisible();
  const markdown = files.filter({ has: page.getByRole("link", { name: md.title }) });
  await expect(markdown.getByText("MD", { exact: true })).toBeVisible();
  await expect(markdown).not.toContainText("стр.");
  await fits(page);
  await page.screenshot({ path: info.outputPath("documents.png") });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "К содержимому" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  const upload = page.getByRole("button", { name: "Загрузить файл" });
  await expect(upload).toBeFocused();
  await upload.press("Enter");
  await (await chooser).setFiles([]);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tab", { name: "Мои документы" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tabpanel")).toBeFocused();
  await page.keyboard.press("Tab");
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  await expect(page.locator('[data-slot="input-group"]').filter({ has: search })).toHaveCSS(
    "outline-width",
    "2px",
  );
  await search.fill("памятка");
  await expect(page.getByRole("link", { name: pdf.title })).toHaveCount(0);
  await search.fill("");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Фильтры" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: pdf.title })).toBeFocused();
  await fits(page);
  await page.keyboard.press("Tab");
  const remove = page.getByRole("button", { name: "Действия с файлом «" + pdf.title + "»" });
  await expect(remove).toBeFocused();
  await remove.press("ArrowUp");
  await expect(page.getByRole("menuitem", { name: "Удалить" })).toBeFocused();
  await page.keyboard.press("Home");
  await expect(page.getByRole("menuitem", { name: "Открыть документ" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Удалить" }).press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Отмена")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  expect(deletes).toBe(0);
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Удалить" }).press("Enter");
  await expect(dialog.getByText("Отмена")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByText("Повторить").click();
  await expect(remove).toHaveCount(0);
  await expect(upload).toBeFocused();
  await page.getByRole("tab", { name: "Примеры" }).click();
  await page.getByRole("button", { name: /Действия с файлом «Памятка/ }).click();
  await expect(page.getByRole("menuitem", { name: "Удалить" })).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("detail retries and opens linked fragment when ready", async ({ page }) => {
  let reads = 0;
  let retries = 0;
  await page.route("**/api/documents/**", (route) => {
    if (route.request().method() === "POST")
      return route.fulfill(
        ++retries === 1 ? { status: 429, json: { error: "Лимит исчерпан" } } : { status: 202 },
      );
    const status = retries < 2 ? "failed" : ++reads === 1 ? "embedding" : "ready";
    return route.fulfill({
      json: {
        document: { ...pdf, status },
        chunks:
          status === "ready"
            ? [{ id: "target", idx: 0, page: 4, tokenCount: 24, content: "Текст документа" }]
            : [],
      },
    });
  });
  await page.goto("/documents/" + pdf.id + "#chunk-target");
  const retry = page.getByRole("button", { name: "Повторить обработку" });
  await retry.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Лимит исчерпан");
  await retry.click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expect(page.getByText(/больше недоступен/)).toHaveCount(0);
  await expect(page.locator("#chunk-target")).toBeFocused({ timeout: 8000 });
  await expect(page.getByRole("navigation", { name: "Содержание" }).getByText("Готов")).toBeVisible();
  await expect(page.getByText(/стр. 4/)).toBeVisible();
});

test("expenses switch periods, zero and fractional charges", async ({ page }, info) => {
  let failed = false;
  const free = { key: "local", requests: 2, costRub: 0 };
  const chat = { key: "chat", requests: 3, costRub: 12.0001 };
  await page.route("**/api/usage", (route) => {
    if (!failed) {
      failed = true;
      return route.fulfill({ status: 500 });
    }
    return route.fulfill({
      json: {
        limit: 50,
        today: 0,
        total: chat.costRub,
        byProvider: [{ ...chat, key: "OpenAI" }, free],
        byKind: [chat, { ...free, key: "embed" }],
        todayBreakdown: { byProvider: [free], byKind: [{ ...free, key: "embed" }] },
      },
    });
  });
  await page.goto("/expenses");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
  await page.getByText("Повторить").click();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByRole("tab", { name: "Сегодня" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "За всё время" }).click();
  await expect(page.getByText("OpenAI")).toBeVisible();
  await expect(page.getByText(/12,0001/).first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("expenses.png") });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByRole("button", { name: "Тёмная тема" }).click();
  const today = page.getByRole("tab", { name: "Сегодня" });
  await today.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      today.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return (
          rect.height >= 44 &&
          [2, rect.height - 2].every(
            (offset) => document.elementFromPoint(rect.left + rect.width / 2, rect.top + offset) === button,
          )
        );
      }),
    )
    .toBe(true);
  await today.press("Space");
  await today.press("End");
  await expect(page.getByRole("tab", { name: "За всё время" })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "За всё время" })).toContainText("OpenAI");
  await page.keyboard.press("ArrowLeft");
  await expect(today).toBeFocused();
  await expect(today).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("OpenAI")).toHaveCount(0);
  await expect(page.getByText("local")).toBeVisible();
  await expect(page.locator('li [aria-hidden="true"] > div').first()).toHaveCSS("width", "0px");
  await fits(page);
});

test("failed list loads again and stops polling after completion", async ({ page }) => {
  let count = 0;
  await page.route("**/api/documents", (route) =>
    ++count === 1 ? route.abort() : route.fulfill({ json: { documents: count === 2 ? [pdf] : [md] } }),
  );
  await page.goto("/documents");
  await page.getByText("Повторить").click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expect(page.getByText("Готов")).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(2300);
  expect(count).toBe(3);
});

test("empty daily detail and exceeded budget", async ({ page }) => {
  await page.route("**/api/usage", (route) =>
    route.fulfill({
      json: {
        today: 0,
        total: 0,
        limit: 10,
        byProvider: [],
        byKind: [],
        todayBreakdown: { byProvider: [], byKind: [] },
      },
    }),
  );
  await page.goto("/expenses");
  await expect(page.getByText("За этот период запросов не было.")).toBeVisible();
  await page.route("**/api/usage", (route) => {
    const row = { key: "chat", costRub: 11, requests: 1 };
    const breakdown = { byKind: [row], byProvider: [{ ...row, key: "model" }] };
    return route.fulfill({
      json: { today: 11, total: 11, limit: 10, ...breakdown, todayBreakdown: breakdown },
    });
  });
  await page.reload();
  await expect(page.getByText(/Лимит превышен на 1,00/)).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
});

test("combines format, status and date order without hiding processing files permanently", async ({
  page,
}) => {
  await page.route("**/api/documents", (route) =>
    route.fulfill({ json: { documents: [pdf, { ...md, createdAt: "2020-01-02" }] } }),
  );
  await page.goto("/documents");
  const files = page.getByRole("list", { name: "Список документов" }).getByRole("link");
  await expect(files.first()).toHaveText(pdf.title);
  await page.getByRole("button", { name: "Сначала старые" }).click();
  await expect(files.first()).toHaveText(md.title);
  await page.getByRole("button", { name: "Фильтры" }).click();
  await page.getByLabel("Формат", { exact: true }).selectOption("PDF");
  await page.getByLabel("Статус", { exact: true }).selectOption("ready");
  await expect(page.getByText("Файлы не найдены")).toBeVisible();
  await page.getByRole("button", { name: "Сбросить поиск и фильтры" }).click();
  await expect(page.getByRole("searchbox")).toBeFocused();
  await expect(files).toHaveCount(2);
  await page.getByLabel("Статус", { exact: true }).selectOption("pending");
  await expect(files).toHaveText([pdf.title]);
  await page.getByText("Сбросить").click();
  await expect(files).toHaveText([pdf.title, md.title]);
});

test("file cards keep sorting and retry separate from opening the document", async ({ page }) => {
  let retried = false;
  await page.route("**/api/documents", (route) =>
    route.fulfill({
      json: {
        documents: [
          { ...pdf, status: retried ? "ready" : "failed", error: retried ? null : "Ошибка чтения" },
          { ...md, createdAt: "2020-01-02" },
        ],
      },
    }),
  );
  await page.route("**/api/documents/" + pdf.id + "/retry", (route) => {
    expect(route.request().method()).toBe("POST");
    retried = true;
    return route.fulfill({ json: { ok: true } });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/documents");
  const list = page.getByRole("list", { name: "Список документов" });
  const links = list.getByRole("link");
  await list.getByRole("button", { name: "Повторить обработку" }).click();
  await expect(list.getByText("Готов", { exact: true })).toHaveCount(2);
  await expect(page).toHaveURL(/\/documents$/);
  await page.getByRole("button", { name: "Фильтры" }).click();
  await page.getByRole("button", { name: "Сначала старые" }).click();
  await expect(links.first()).toHaveText(md.title);
  await fits(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Сначала новые" }).click();
  await expect(links.first()).toHaveText(pdf.title);
  await expect(links.first()).toHaveAttribute("href", "/documents/" + pdf.id);
});

async function workspace(page: Page) {
  const titles = [
    "Правила клиники «Северная»",
    "Стоимость услуг",
    "Подготовка к анализам",
    "Согласие на обработку данных",
    "График работы врачей",
    "Программа ДМС",
    "Памятка пациента",
  ];
  const documents = titles.map((title, i) => ({
    ...pdf,
    title,
    id: i ? "doc-" + i : pdf.id,
    status: i === 1 ? "parsing" : "ready",
    createdAt: new Date(Date.UTC(2026, 11, 26 - i, 12)).toISOString(),
    mime: [
      pdf.mime,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/markdown",
    ][i % 3],
    sizeBytes: [1230, 248, 12, 870, 124, 2457, 8][i] * 1024,
    pageCount: 3,
  }));
  const chunks = [
    ["Запись", "Запись к врачу открыта ежедневно с 07:30 до 20:00."],
    ["Запись", "Отмена записи бесплатна не позднее чем за 4 часа."],
    [
      "Запись",
      "Первичный приём длится 30 минут.\n\nЕсли пациент опаздывает больше чем на 15 минут, приём переносят.",
    ],
    ["Дети и сопровождающие", "Дети до 15 лет принимаются только с законным представителем."],
    ["Оплата услуг", "Возможна оплата картой."],
    ["Возврат средств", "Возврат на карту."],
    ["Контакты", "Адрес клиники"],
  ].map(([heading, content], idx) => ({
    id: "part-" + idx,
    idx,
    heading,
    content,
    tokenCount: 12,
    page: idx < 4 ? 1 : idx < 6 ? 2 : 3,
  }));
  const byProvider = [
    { key: "OpenAI", requests: 32, costRub: 24.3 },
    { key: "YandexGPT", requests: 16, costRub: 10.8 },
    { key: "GigaChat", requests: 8, costRub: 3.3 },
  ];
  const byKind = [
    { key: "chat", requests: 25, costRub: 31.2 },
    { key: "embed", requests: 29, costRub: 7.2 },
    { key: "tool", requests: 2, costRub: 0 },
  ];
  const rows = [
    "Отмена записи",
    "Цены на консультации",
    "Подготовка к приёму",
    "Документы пациента",
    "Время работы клиники",
    "Как получить справку",
  ].map((title, i) => ({
    title,
    id: "chat-" + i,
    updatedAt: new Date(Date.now() - (i < 3 ? 0 : 86400000)).toISOString(),
  }));
  await page.route("**/api/chats?space=*", (r) => r.fulfill({ json: rows }));
  await page.route("**/api/documents", (r) => r.fulfill({ json: { documents } }));
  await page.route("**/api/documents/**", (r) => r.fulfill({ json: { document: documents[0], chunks } }));
  await page.route("**/api/usage", (r) =>
    r.fulfill({
      json: {
        today: 38.4,
        total: 624.8,
        limit: 100,
        byProvider: [{ key: "OpenAI", requests: 1246, costRub: 624.8 }],
        byKind: [],
        todayBreakdown: { byKind, byProvider },
      },
    }),
  );
}

const documentUrl = "/documents/" + pdf.id + "#chunk-part-1";

for (const width of [390, 1500]) {
  for (const colorScheme of ["dark", "light"] as const) {
    test(`library, reader and costs ${width} ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: width === 390 ? 844 : 890 });
      await workspace(page);
      for (const [name, url, selector] of [
        ["files", "/documents", ".file-item"],
        ["reader", documentUrl, "#chunk-part-1"],
        ["cost", "/expenses", ".cost-row"],
      ]) {
        if (name === "cost" && width === 390) await page.setViewportSize({ width, height: 936 });
        await page.goto(url);
        await expect(page.locator(selector).first()).toBeVisible();
        if (width === 1500)
          await expect(page.getByRole("button", { name: "Отмена записи", exact: true })).toBeVisible();
        await fits(page);
        await page.evaluate(() => document.fonts.ready);
        await expect.soft(page).toHaveScreenshot(`${name}-${width}-${colorScheme}.png`);
      }
    });
  }
}

test("mobile outline, literal search, zoom and asking in the selected document", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await workspace(page);
  await page.goto(documentUrl);
  await expect(page.locator("#chunk-part-1")).toBeFocused();
  await page.getByRole("button", { name: "Разделы" }).click();
  await page.getByRole("button", { name: /Оплата услуг/ }).click();
  await expect(page.locator("#chunk-part-4")).toBeFocused();
  await page.getByRole("button", { name: "Увеличить текст" }).click();
  await expect(page.getByText("110%")).toBeVisible();
  await page.getByRole("button", { name: "Поиск в документе" }).click();
  await page.getByRole("searchbox").fill("записи");
  await expect(page.locator("mark")).toHaveText("записи");
  await page.getByRole("searchbox").fill(".*");
  await expect(page.getByText("Не найдено")).toBeVisible();
  await fits(page);
  await page.getByRole("searchbox").fill("карт");
  await page.getByRole("button", { name: "Следующий результат" }).click();
  await expect(page.locator("#chunk-part-5 mark")).toHaveText("карт");
  await page.getByRole("button", { name: "Поиск в документе" }).click();
  await page.getByRole("button", { name: "Следующая страница" }).click();
  await expect(page.getByText("Адрес клиники")).toBeVisible();
  await page.getByRole("link", { name: "Спросить по файлу" }).click();
  await page.getByRole("button", { name: "Выбрать документы" }).click();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: /Северная/ })).toBeChecked();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Открыть меню" }).click();
  await page.getByRole("button", { name: "Новый диалог" }).click();
  await expect(page.getByRole("button", { name: /Мои документы · Выбрать документы/ })).toBeVisible();
});

test("reading mode, zoom focus, cancellation and scoped chat from the file menu", async ({ page }) => {
  await workspace(page);
  await page.goto(documentUrl);
  const zoom = page.getByRole("button", { name: "Увеличить текст" });
  await zoom.focus();
  await page.keyboard.press("Enter");
  await expect(zoom).toBeFocused();
  await page.getByRole("button", { name: "Развернуть документ" }).click();
  await expect(page.getByRole("navigation", { name: "Основная навигация" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "Основная навигация" })).toBeVisible();
  const menu = page.getByRole("button", { name: /Действия с файлом/ });
  await menu.click();
  await page.getByRole("menuitem", { name: "Удалить" }).click();
  await expect(page.getByRole("dialog", { name: "Удалить документ?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.getByRole("link", { name: "Все документы" }).click();
  await page.waitForURL(/\/documents$/);
  const actions = page.getByRole("button", { name: /Действия с файлом «Правила/ });
  await actions.focus();
  await actions.press("Enter");
  await page.getByRole("menuitem", { name: "Спросить по файлу" }).press("Enter");
  await expect(page.getByRole("button", { name: "Выбрать документы" })).toContainText(/Выбрано *1/);
});

test.beforeEach(async ({ page }) => {
  const login = await page.request.post("/api/auth/demo");
  expect(login.status()).toBe(200);
});
