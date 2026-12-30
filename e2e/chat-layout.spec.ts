import { expect, test, type Page } from "@playwright/test";

const documentId = "fe630dbb-bcd7-4aa3-815b-33f21ce80c64";
const documentTitle = "Правила клиники «Северная».pdf";
const sources = [1, 2].map((n) => ({
  documentId,
  documentTitle,
  n,
  chunkId: "section-" + n,
  page: 6 + n,
  heading: "Запись на приём",
  score: 0.1,
  flagged: false,
  content:
    n === 1
      ? "Запись на приём открыта ежедневно с 07:30 до 20:00. При отмене записи предупредите администратора."
      : "Дополнительная информация.",
}));

async function fixture(
  page: Page,
  answer = ["Запись открыта до 20:00 [", "1]."],
  title = documentTitle,
  path = "/chat",
) {
  const citations = sources.map((s) => ({ ...s, documentTitle: title }));
  await page.context().route("**/api/documents/*", (route) =>
    route.fulfill({
      json: {
        document: {
          id: documentId,
          title: documentTitle,
          status: "ready",
          error: null,
          demo: false,
          createdAt: new Date().toISOString(),
        },
        chunks: Array.from({ length: 10 }, (_, idx) => ({
          idx,
          id: "section-" + (idx - 5),
          content: idx === 6 ? sources[0].content : "Другой текст. ".repeat(20),
          tokenCount: 40,
          page: idx + 1,
        })),
      },
    }),
  );
  await page.route("**/api/providers", (route) => route.fulfill({ json: { providers: [] } }));
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      contentType: "text/event-stream",
      body:
        [
          { type: "data-citations", data: citations },
          { type: "start" },
          { type: "text-start", id: "a" },
          ...answer.map((delta) => ({ type: "text-delta", id: "a", delta })),
          { type: "text-end", id: "a" },
          { type: "finish" },
        ]
          .map((event) => "data: " + JSON.stringify(event) + "\n\n")
          .join("") + "data: [DONE]\n\n",
    }),
  );
  await Promise.all([page.waitForResponse("**/api/providers"), page.goto(path)]);
  await page.evaluate(() => document.fonts.ready);
}

for (const width of [320, 360, 390, 768, 1024, 1440]) {
  for (const theme of ["light", "dark"] as const) {
    test(`chat ${width} ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.emulateMedia({ colorScheme: theme });
      await fixture(page);
      await expect(page.getByRole("heading", { name: "Спросите по документам" })).toBeInViewport({
        ratio: 1,
      });
      await expect(page.getByRole("textbox")).toBeInViewport({ ratio: 1 });
      const gap = await page.getByRole("textbox").evaluate((field) => {
        const group = field.parentElement!;
        const style = getComputedStyle(group);
        const available = group.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return Math.abs(available - field.getBoundingClientRect().width);
      });
      expect(gap).toBeLessThan(1);
      await page.screenshot({ path: info.outputPath("empty.png") });
      await page.getByRole("button", { name: /Где получить/ }).click();
      const citation = page.getByRole("button", { name: /Источник \[1\]/ });
      await expect(citation).toHaveCount(1);
      await expect(page.getByRole("button", { name: /Источник \[2\]/ })).toHaveCount(0);
      await citation.focus();
      await page.keyboard.press("Enter");
      const source = page.getByRole(width < 1280 ? "dialog" : "complementary", { name: "Источник [1]" });
      await expect(source).toBeVisible();
      await expect(source.locator("mark")).toHaveText("до 20:00");
      await expect(source.getByText(/стр. 7/)).toBeVisible();
      await expect(source.getByRole("link")).toBeInViewport({ ratio: 1 });
      const title = source.getByRole("heading", { name: "Источник [1]" });
      await expect(title).toBeFocused();
      await expect(title).toBeInViewport();
      await expect(title).toHaveAccessibleName(/^Источник \[1\] .+/);
      await page.keyboard.press("Tab");
      const firstAction = source.getByRole("button").first();
      await expect(firstAction).toBeFocused();
      await expect(firstAction).toHaveCSS("outline-style", "solid");
      await page.screenshot({ path: info.outputPath("source.png") });
      expect(await page.locator("main section").evaluate((el) => el.clientWidth)).toBeGreaterThanOrEqual(
        Math.min(width, 600),
      );
      if (width < 640) {
        expect((await source.boundingBox())!.height).toBeGreaterThanOrEqual(page.viewportSize()!.height - 1);
        await expect(source.getByRole("button", { name: "Вернуться к ответу" })).toBeInViewport();
      }
      await page.keyboard.press("Escape");
      await expect(source).toBeHidden();
      await expect(citation).toBeFocused();
      await page.locator("summary").click();
      await page.getByRole("button", { name: /^2 Правила.*стр\. 8.*Сверить с оригиналом/ }).click();
      await expect(page.getByText("Дополнительная информация.")).toBeVisible();
    });
  }
}

test("links to the selected fragment in a separate tab", async ({ page }) => {
  await fixture(page);
  await page.getByRole("textbox").fill("Вопрос [1]");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /Источник \[1\]/ }).click();
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: /Открыть в документе/ }).click();
  const tab = await popup;
  await expect(tab).toHaveURL(new RegExp(documentId + "#chunk-section-1$"));
  await expect(tab.locator("li[aria-current='location']")).toBeInViewport();
  await expect(tab.locator("li[aria-current='location']")).toBeFocused();
  await expect(tab.locator("li[aria-current='location']")).toContainText("20:00");
});

test("old inline citation preserves the scroll position on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 680 });
  await fixture(page, ["В начале [1].\n", "Длинное пояснение.\n".repeat(90), "В конце [1]. Номер [99]."]);
  await page.getByRole("button", { name: /Где получить/ }).click();
  const refs = page.getByRole("button", { name: /Источник \[/ });
  await expect(refs).toHaveCount(2);
  const viewport = page.locator("[data-slot=message-scroller-viewport]");
  await refs.first().scrollIntoViewIfNeeded();
  await refs.first().click();
  const top = await viewport.evaluate((el) => el.scrollTop);
  await page.getByRole("button", { name: "Закрыть источник" }).click();
  await expect(refs.first()).toBeFocused();
  expect(await viewport.evaluate((el) => el.scrollTop)).toBe(top);
  await expect(refs.first()).toBeInViewport();
});

test("keeps the composer available with a reduced visual viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  const input = page.getByRole("textbox");
  await input.focus();
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, "height", { value: 410 });
    visualViewport!.dispatchEvent(new Event("resize"));
  });
  const box = (await input.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(410);
  await input.fill("Текст");
  await page.keyboard.press("Shift+Enter");
  await expect(input).toHaveValue("Текст\n");
});

for (const theme of ["light", "dark"] as const) {
  test("long filenames and 200% reflow " + theme, async ({ page }, info) => {
    // Effective CSS viewport of 1440 × 900 at 200% page zoom.
    await page.setViewportSize({ width: 720, height: 450 });
    await page.emulateMedia({ colorScheme: theme });
    await fixture(page, undefined, "Регламент".repeat(22) + ".pdf");
    await page.getByRole("button", { name: /Где получить/ }).click();
    const citation = page.getByRole("button", { name: /Источник \[1\]/ });
    await citation.click();
    const panel = page.getByRole("dialog", { name: "Источник [1]" });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("button", { name: "Закрыть источник" })).toBeInViewport({ ratio: 1 });
    await expect(panel.getByRole("link")).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("reflow.png") });
    await page.keyboard.press("Escape");
    await expect(citation).toBeFocused();
    await expect(page.getByRole("textbox")).toBeInViewport({ ratio: 1 });
  });
}

test("refusal hides unrelated results and source markers", async ({ page }) => {
  await fixture(page, ["В документах этого нет."]);
  await page.getByRole("button", { name: /Где получить/ }).click();
  await expect(page.getByText("В документах этого нет.")).toBeVisible();
  await expect(page.locator("details")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Источник/ })).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test("visual baseline and reduced motion " + colorScheme, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await fixture(page);
    await expect(page.getByRole("textbox")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect.soft(page).toHaveScreenshot("welcome-" + colorScheme + ".png");
    await page.getByRole("button", { name: /Где получить/ }).click();
    await page.getByRole("button", { name: /Источник \[1\]/ }).click();
    const source = page.getByRole("complementary", { name: "Источник [1]" });
    await expect(source).toHaveCSS("animation-name", "none");
    await expect.soft(page).toHaveScreenshot("source-" + colorScheme + ".png");
  });
}

test("workspace switches between rail, search, reader and mobile drawer", async ({ page }, info) => {
  await page.setViewportSize({ width: 1500, height: 890 });
  await page.route(/\/api\/chats(\?.*)?$/, (route) => {
    const term = new URL(route.request().url()).searchParams.get("q") ?? "";
    const chats = [
      { externalId: "first", title: "Отмена записи", updatedAt: new Date().toISOString() },
      { externalId: "second", title: "Цены на консультации", updatedAt: new Date().toISOString() },
    ].filter((row) => row.title.toLowerCase().includes(term.toLowerCase()));
    return route.fulfill({ json: { chats, nextCursor: null } });
  });
  await fixture(page);
  await page.keyboard.press("Control+k");
  await page.getByRole("searchbox").fill("цены");
  await expect(page.getByRole("dialog").getByText("Цены на консультации")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Отмена записи", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Где получить/ }).click();
  await page.getByRole("button", { name: /^1 .*Страница 7.*Сверить с оригиналом/ }).click();
  const panel = page.getByRole("complementary", { name: /Источник/ });
  await expect(panel.getByText("стр. 7 из 10")).toBeVisible();
  await page.screenshot({ path: info.outputPath("wide.png"), animations: "disabled" });
  await panel.getByRole("button", { name: "Вперёд по документу" }).click();
  await expect(panel.getByText("стр. 8 из 10")).toBeVisible();
  await panel.getByText("К цитате").click();
  await panel.getByRole("button", { name: "Увеличить текст" }).click();
  await expect(panel.getByText("110%")).toBeVisible();
  await panel.getByRole("button", { name: "Развернуть документ" }).click();
  await expect(page.getByRole("dialog", { name: /Источник/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Свернуть историю" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Развернуть историю" })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 720 });
  await page.getByRole("button", { name: "Открыть меню" }).click();
  await expect(page.getByRole("dialog", { name: "Меню" }).getByText("Цены на консультации")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Открыть меню" })).toBeFocused();
});

test("scoped requests and local response ratings fit the narrow composer", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route("**/api/documents", (route) =>
    route.fulfill({
      json: {
        documents: [
          {
            id: documentId,
            title: documentTitle,
            status: "ready",
            mime: "application/pdf",
            pageCount: 10,
            createdAt: "",
            sizeBytes: 500,
            demo: false,
            error: null,
          },
        ],
      },
    }),
  );
  await page.addInitScript(() => sessionStorage.setItem("da-library-space", "personal"));
  await fixture(page);
  await page.getByRole("button", { name: "Выбрать документы" }).click();
  await page.getByRole("checkbox").check();
  await page.getByText("Применить").click();
  const outgoing = page.waitForRequest("**/api/chat");
  await page.getByRole("textbox").fill("Запись");
  await page.getByRole("button", { name: "Спросить" }).click();
  expect((await outgoing).postDataJSON().turn.documentIds).toEqual([documentId]);
  const like = page.getByRole("button", { name: "Полезно" });
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Не помогло" }).click();
  await expect(like).toHaveAttribute("aria-pressed", "false");
  expect(await page.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("restored conversation links a verbatim fact and offers related questions", async ({ page }, info) => {
  await page.setViewportSize({ width: 1500, height: 890 });
  await page.emulateMedia({ colorScheme: "light" });
  const rows = [
    "Отмена записи",
    "Цены на консультации",
    "Подготовка к приёму",
    "Документы пациента",
    "Время работы клиники",
    "Как получить справку",
  ].map((title, index) => ({
    id: "chat-" + index,
    title,
    updatedAt: new Date(Date.now() - (index < 3 ? 0 : 86400000)).toISOString(),
  }));
  const source = {
    ...sources[0],
    heading: "Запись",
    page: 1,
    content: [
      "Запись к врачу открыта ежедневно с 07:30 до 20:00.",
      "Отмена записи бесплатна не позднее чем за 4 часа.",
      "Первичный приём длится 30 минут.",
      "Если пациент опаздывает больше чем на 15 минут, приём переносят.",
    ].join("\n\n"),
  };
  await page.route("**/api/chats?space=*", (route) => route.fulfill({ json: rows }));
  await page.route("**/api/chats/chat-0", (route) =>
    route.fulfill({
      json: {
        ...rows[0],
        space: "examples",
        messages: [
          {
            id: "question",
            role: "user",
            parts: [{ type: "text", text: "За сколько часов можно отменить запись бесплатно?" }],
          },
          {
            id: "reply",
            role: "assistant",
            parts: [
              { type: "data-citations", data: [source] },
              { type: "text", text: "Бесплатная отмена — за 4 часа или раньше до начала приёма [1]." },
            ],
          },
        ],
      },
    }),
  );
  await page.route("**/api/documents/*", (route) =>
    route.fulfill({
      json: {
        document: { id: documentId, title: documentTitle, status: "ready", error: null, pageCount: 3 },
        chunks: [{ id: source.chunkId, content: source.content, tokenCount: 70, page: 1, idx: 0 }],
      },
    }),
  );
  await fixture(page);
  await page.getByRole("button", { name: "Отмена записи", exact: true }).click();
  const link = page.getByRole("button", { name: /Источник \[1\]/ });
  await expect(link).toHaveText("за 4 часа");
  await link.click();
  await expect(page.locator("mark")).toHaveText("за 4 часа");
  await expect(page.getByText("стр. 1 из 3")).toBeVisible();
  await page.mouse.move(0, 0);
  const capture = (name: string) =>
    page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
  await capture("light");
  await page.getByRole("button", { name: "Тёмная тема" }).click();
  await capture("dark");
  await page.getByRole("button", { name: "Развернуть историю" }).click();
  await expect(page.getByRole("dialog", { name: "Меню" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Скрыть панель" }).click();
  await page.getByRole("button", { name: "Свернуть историю" }).click();
  await capture("rail");
  await page.getByRole("button", { name: "Показать панель" }).click();
  await expect(page.locator("mark")).toBeVisible();
  await page.getByRole("button", { name: "Что будет при опоздании?" }).click();
  await expect(page.getByText("Что будет при опоздании?", { exact: true })).toBeVisible();
});

test.beforeEach(async ({ page }) => {
  const login = await page.request.post("/api/auth/demo");
  expect(login.status()).toBe(200);
});

for (const limit of ["messages", "characters"] as const) {
  test("keeps a scoped draft at the " + limit + " limit", async ({ page }, info) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const messages = Array.from({ length: limit === "messages" ? 32 : 6 }, (_, i) => ({
      role: i % 2 ? "assistant" : "user",
      id: String(i),
      metadata: { documentIds: [documentId] },
      parts: [
        { type: "text", text: limit === "messages" ? "Вопрос и ответ" : "я".repeat(i === 5 ? 3998 : 4000) },
      ],
    }));
    await page.addInitScript(() => sessionStorage.setItem("da-active-conversation", "full"));
    await page.route("**/api/chats/full", (route) =>
      route.fulfill({ json: { id: "full", space: "personal", title: "История", messages } }),
    );
    const requests: string[] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/api/chat")) requests.push(r.url());
    });
    await fixture(page, undefined, undefined, limit === "messages" ? "/chat/full" : "/chat");
    await expect(page.getByRole("heading", { name: "История" })).toBeVisible();
    const input = page.getByRole("textbox", { name: "Вопрос по документам" });
    await input.focus();
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, "height", { value: 380 });
      visualViewport!.dispatchEvent(new Event("resize"));
    });
    if (limit === "characters") {
      await input.fill("да");
      await expect(page.getByRole("button", { name: "Спросить" })).toBeEnabled();
    }
    const text = "Какой телефон у регистратуры?";
    await input.fill(text);
    await input.press("Enter");
    await expect(input).toHaveValue(text);
    await expect(page.getByRole("button", { name: "Спросить" })).toBeDisabled();
    const transfer = page.getByRole("button", { name: "Перенести в новый чат" });
    await expect(transfer).toBeVisible();
    await page.screenshot({ path: info.outputPath("limit.png") });
    await transfer.click();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(input).toHaveValue(text);
    await expect(input).toBeFocused();
    await expect(page.getByRole("button", { name: "Спросить" })).toBeEnabled();
    const box = await input.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(380);
    expect(requests).toHaveLength(0);
    const request = page.waitForRequest("**/api/chat");
    await input.press("Enter");
    const body = (await request).postDataJSON();
    expect(body.id).not.toBe("full");
    expect(body.previousId).toBeNull();
    expect(body.turn).toMatchObject({ text, documentIds: [documentId] });
  });
}

test("preserves an oversized paste for editing and accepts exactly 4000 characters", async ({ page }) => {
  await fixture(page);
  const input = page.getByRole("textbox");
  const text = "я".repeat(4000);
  await input.fill(text + "а");
  await input.press("Enter");
  await expect(input).toHaveValue(text + "а");
  await expect(input).toHaveAccessibleDescription(/Сократите вопрос/);
  await input.fill(text);
  const request = page.waitForRequest("**/api/chat");
  await input.press("Enter");
  expect((await request).postDataJSON().turn.text).toBe(text);
});
