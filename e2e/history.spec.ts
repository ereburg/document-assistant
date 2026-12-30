import { makeScan } from "./scan";
import { createServer } from "node:http";
import { expect, test, type Page } from "@playwright/test";

async function askWhenReady(page: Page, text: string) {
  const input = page.getByRole("textbox", { name: "Вопрос по документам" });
  await input.fill(text);
  await expect(page.getByRole("button", { name: "Спросить", exact: true })).toBeEnabled();
  await input.press("Enter");
}

test("two answers, restored sources, deleted document and isolated history", async ({
  page,
  playwright,
  baseURL,
}, info) => {
  const model = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const question = JSON.parse(raw).messages.at(-1).content;
    const text = question.includes("Тарифы") ? "Стоимость 500 рублей [1]." : "Запись до 20:00 [1].";
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const delta of [{ role: "assistant", content: text }, {}]) {
      const event = {
        id: "local",
        model: "fixture",
        created: 1,
        object: "chat.completion.chunk",
        choices: [{ index: 0, delta, finish_reason: delta.content ? null : "stop" }],
      };
      res.write("data: " + JSON.stringify(event) + "\n\n");
    }
    res.end("data: [DONE]\n\n");
  });
  await new Promise<void>((resolve, reject) =>
    model.once("error", reject).listen(39117, "127.0.0.1", resolve),
  );
  const other = await playwright.request.newContext({ baseURL });
  expect((await other.post("/api/auth/demo")).status()).toBe(200);
  const api = page.request;
  try {
    await page.goto("/chat");
    await page.getByRole("button", { name: "Мои документы", exact: true }).click();
    await expect(page.getByRole("button", { name: "Добавить документ", exact: true })).toBeVisible();
    const field = page.getByRole("textbox", { name: "Вопрос по документам" });
    await field.focus();
    const docs = ["Запись до 20:00", "Тарифы 500 рублей"];
    const ids = [];
    for (const [i, text] of docs.entries()) {
      const upload = await api.post("/api/documents", {
        multipart: {
          file: {
            name: i ? "Тарифы.md" : "Правила.md",
            mimeType: "text/markdown",
            buffer: Buffer.from(text),
          },
        },
      });
      expect(upload.status()).toBe(201);
      ids.push((await upload.json()).id);
    }
    await expect
      .poll(
        async () =>
          (await (await api.get("/api/documents")).json()).documents.filter(
            (d: { status: string; demo: boolean }) => !d.demo && d.status === "ready",
          ).length,
        { timeout: 20000 },
      )
      .toBe(2);

    await expect(field).toBeFocused();
    const history = page.getByRole("button", { name: "Поиск по истории диалогов" });
    const citations = page.getByRole("button", { name: /Источник \[1\]/ });
    for (const [i, text] of docs.entries()) {
      await askWhenReady(page, text);
      await expect(citations).toHaveCount(i + 1);
      await expect(history).toBeEnabled();
    }
    await page.getByRole("button", { name: "Об ответе" }).first().click();
    await expect(page.getByText(/нет данных о токенах и стоимости/)).toBeVisible();
    await expect(page.getByText(/0\+0 токенов/)).toHaveCount(0);
    const list = (await (await api.get("/api/chats")).json()).chats;
    expect(list).toHaveLength(1);
    const path = "/api/chats/" + list[0].externalId;
    const saved = await (await api.get(path)).json();
    expect(saved.messages).toHaveLength(4);
    expect(saved.messages[1].metadata.firstTokenMs).toBeGreaterThanOrEqual(0);
    expect(saved.messages[1].parts).toContainEqual(
      expect.objectContaining({ type: "text", text: "Запись до 20:00 [1]." }),
    );
    expect(saved.messages[3].parts).toContainEqual(
      expect.objectContaining({ type: "text", text: "Стоимость 500 рублей [1]." }),
    );
    expect((await (await other.get("/api/chats")).json()).chats).toEqual([]);
    expect((await other.get(path)).status()).toBe(404);
    expect((await other.patch(path, { data: { title: "Test" } })).status()).toBe(404);
    expect((await other.delete(path)).status()).toBe(404);

    await page.reload();
    await expect(citations).toHaveCount(2);
    for (const [i, text] of docs.entries()) {
      await citations.nth(i).click();
      await expect(page.locator("blockquote")).toHaveText(text);
      await page.keyboard.press("Escape");
    }
    await page.getByRole("link", { name: "Расходы" }).click();
    await expect(page).toHaveURL(/expenses$/);
    await page.getByRole("link", { name: "Чат" }).click();
    await expect(citations).toHaveCount(2);
    await askWhenReady(page, docs[1]);
    await expect(citations).toHaveCount(3);
    await expect(history).toBeEnabled();
    const continued = await (await api.get(path)).json();
    expect(continued.messages.slice(0, 4)).toEqual(saved.messages);
    expect(continued.messages).toHaveLength(6);
    await api.delete("/api/documents/" + ids[0]);
    await page.reload();
    await expect(page.getByText("Источник [1] больше недоступен")).toBeVisible();
    await expect(citations).toHaveCount(2);

    await page.getByRole("button", { name: "Новый диалог" }).click();
    await expect(citations).toHaveCount(0);
    await askWhenReady(page, docs[1]);
    await expect(citations).toHaveCount(1);
    await expect(history).toBeEnabled();
    expect((await (await api.get("/api/chats")).json()).chats).toHaveLength(2);
    await history.click();
    await page.getByRole("button", { name: /Переименовать «Запись/ }).click();
    const titleField = page.getByLabel("Название диалога");
    await titleField.fill("   ");
    await titleField.press("Enter");
    await expect(titleField).toBeFocused();
    await expect(titleField).toHaveAccessibleDescription("Введите название диалога");
    await titleField.fill("Правила и тарифы");
    await expect(titleField).toHaveAttribute("aria-invalid", "false");
    await page.getByRole("button", { name: "Сохранить" }).click();
    await page.getByRole("searchbox").fill("тарифы");
    await expect(page.getByRole("dialog").getByText("Правила и тарифы", { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath("history.png") });
    await page.getByRole("dialog").getByText("Правила и тарифы", { exact: true }).click();
    await expect(citations).toHaveCount(2);
    await page.setViewportSize({ width: 320, height: 568 });
    await history.click();
    await expect(page.getByRole("button", { name: /Удалить «Правила/ })).toBeInViewport();
    await page.screenshot({ path: info.outputPath("mobile.png") });
    const removeChat = page.getByRole("button", { name: /Удалить «Правила/ });
    await removeChat.press("Enter");
    const confirmation = page.getByRole("dialog", { name: "Удалить диалог?" });
    await expect(confirmation.getByText("Отмена")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(confirmation).toHaveCount(0);
    await expect(removeChat).toBeFocused();
    await page.getByRole("button", { name: /Удалить «Правила/ }).click();
    await page.getByRole("button", { name: "Удалить", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect((await api.get(path)).status()).toBe(404);
    expect((await (await api.get("/api/chats")).json()).chats).toHaveLength(1);
    expect((await api.get("/api/documents/" + ids[1])).status()).toBe(200);
  } finally {
    model.close();
    model.closeAllConnections();
    await other.dispose();
  }
});

test("upload, refusal, cancellation and explicit CRM approval", async ({ page }) => {
  const deliveries: unknown[] = [];
  let calls = 0;
  const lead = { name: "Тест", contact: "demo@example.invalid", summary: "Запись" };
  const model = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    if (req.url === "/crm") {
      deliveries.push(JSON.parse(raw));
      res.end("{}");
      return;
    }
    calls++;
    const last = JSON.parse(raw).messages.at(-1);
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    function emit(delta: object, finish_reason: string | null = null) {
      res.write(
        "data: " +
          JSON.stringify({
            id: "local",
            model: "fixture",
            created: 1,
            object: "chat.completion.chunk",
            choices: [{ index: 0, delta, finish_reason }],
          }) +
          "\n\n",
      );
    }
    if (last.role === "tool") {
      emit({ role: "assistant", content: "Решение принято." });
      emit({}, "stop");
    } else if (last.content.includes("медленно")) {
      emit({ role: "assistant", content: "Начало ответа" });
      return;
    } else {
      emit({
        role: "assistant",
        tool_calls: [
          {
            index: 0,
            type: "function",
            id: "call-" + calls,
            function: { name: "create_lead", arguments: JSON.stringify(lead) },
          },
        ],
      });
      emit({}, "tool_calls");
    }
    res.end("data: [DONE]\n\n");
  });
  await new Promise<void>((resolve, reject) =>
    model.once("error", reject).listen(39117, "127.0.0.1", resolve),
  );
  try {
    await page.goto("/documents");
    for (const text of ["Записаться", "Ответь медленно"]) {
      await page.locator("input[type=file]").setInputFiles({
        name: text + ".md",
        mimeType: "text/markdown",
        buffer: Buffer.from(text),
      });
      await expect(page.getByRole("listitem").filter({ hasText: text }).getByText("Готов")).toBeVisible({
        timeout: 15000,
      });
    }
    await page.getByRole("link", { name: "Контекст · Чат", exact: true }).click();
    const input = page.getByRole("textbox");
    const fresh = page.getByRole("button", { name: "Новый диалог" });
    await askWhenReady(page, "Астероиды");
    await expect(page.getByText("В документах этого нет.", { exact: true })).toBeVisible();
    expect(calls).toBe(0);
    for (const approved of [false, true]) {
      await fresh.click();
      await askWhenReady(page, "Записаться");
      await expect(page.getByText("Отправить заявку?")).toBeVisible();
      await expect(fresh).toBeEnabled();
      expect(deliveries).toEqual([]);
      await page.getByRole("button", { name: approved ? "Отправить" : "Не отправлять", exact: true }).click();
      await expect(page.getByText(approved ? "Заявка отправлена." : "Заявка не отправлена.")).toBeVisible();
      await expect(fresh).toBeEnabled();
      expect(deliveries).toEqual(approved ? [{ ...lead, source: "document-assistant" }] : []);
    }
    await fresh.click();
    await askWhenReady(page, "Ответь медленно");
    await expect(page.getByText("Начало ответа")).toBeVisible();
    await page.getByRole("button", { name: "Стоп" }).click();
    await expect(fresh).toBeEnabled();
    await expect(input).toBeEditable();
  } finally {
    model.close();
    model.closeAllConnections();
  }
});

test("PDF original, private access, chat citation and exact page in a new tab", async ({
  page,
  playwright,
  baseURL,
}, info) => {
  const other = await playwright.request.newContext({ baseURL });
  expect((await other.post("/api/auth/demo")).status()).toBe(200);
  const api = page.request;
  await page.setContent(`<style>
    @page{size:600px 800px;margin:0}body{margin:0;color:#173c36;font:18px/1.6 Arial}
    section{break-before:page}header{background:#154c44;padding:36px 46px;color:white;font-weight:bold}
    main{padding:10px 46px}h1{font: bold 34px Georgia;margin:38px 0 25px}table{width:100%;border-collapse:collapse;font-size:16px}
    td{padding:12px;border:1px solid #b1c8b9}tr:first-child{background:#e2eee5}p{margin:22px 0}
  </style><section><header>СЕВЕРНАЯ</header><main><h1>Памятка пациента</h1>Регламент клиники.</main></section>
  <section><header>СЕВЕРНАЯ　 /　 Правила клиники</header><main><h1>Запись на приём</h1>
    <table><tr><td>Отделение</td><td>Приём заявок</td></tr><tr><td>Терапия</td><td>07:30 – 20:00</td></tr>
    <tr><td>Стоматология</td><td>09:00 – 19:00</td></tr></table>
    <p>Пожалуйста, предупредите администратора.</p>
    <p>Отмена записи бесплатна не позднее чем за 4 часа до начала приёма.</p>
    <p>Первичный приём длится 30 минут.</p></main></section>`);
  const buffer = await page.pdf({
    printBackground: true,
    preferCSSPageSize: true,
    path: info.outputPath("original.pdf"),
  });
  await page.goto("/chat");
  const upload = await api.post("/api/documents", {
    multipart: { file: { name: "Правила.pdf", mimeType: "application/pdf", buffer } },
  });
  expect(upload.status()).toBe(201);
  const { id } = await upload.json();
  const url = "/api/documents/" + id;
  try {
    await expect
      .poll(async () => (await (await api.get(url)).json()).document.status, { timeout: 20000 })
      .toBe("ready");
    const { document: doc, chunks } = await (await api.get(url)).json();
    expect(doc.pageCount).toBe(2);
    expect((await other.get(url + "/original")).status()).toBe(404);
    const original = await api.get(url + "/original");
    expect(original.headers()["cache-control"]).toContain("no-store");
    expect((await original.body()).equals(buffer)).toBe(true);
    const chunk = chunks.find((c: { content: string }) => c.content.includes("бесплатна"));
    expect(chunk.page).toBe(2);
    const source = {
      ...chunk,
      documentId: id,
      chunkId: chunk.id,
      documentTitle: doc.title,
      n: 1,
      score: 1,
      flagged: false,
    };
    await page.route("**/api/chat", (route) =>
      route.fulfill({
        contentType: "text/event-stream",
        body:
          [
            { type: "data-citations", data: [source] },
            { type: "start" },
            { type: "text-start", id: "a" },
            { type: "text-delta", id: "a", delta: "Бесплатная отмена — за 4 часа [1]." },
            { type: "text-end", id: "a" },
            { type: "finish" },
          ]
            .map((e) => "data: " + JSON.stringify(e) + "\n\n")
            .join("") + "data: [DONE]\n\n",
      }),
    );
    await page.setViewportSize({ width: 1500, height: 890 });
    await page.getByRole("textbox").fill("Когда отменить запись бесплатно?");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: /Источник \[1\]/ }).click();
    const sheet = page.locator(".pdf-sheet");
    await expect(sheet.locator("canvas")).toBeVisible({ timeout: 10000 });
    await expect(sheet.locator("mark").first()).toBeInViewport();
    const quote = () =>
      sheet.locator("mark").evaluateAll((els) =>
        els
          .map((e) => e.textContent)
          .join("")
          .replace(/\s/g, ""),
      );
    expect(await quote()).toBe("Отменазаписибесплатнанепозднеечемза4часадоначалаприёма.");
    await page.screenshot({ path: info.outputPath("chat.png"), animations: "disabled" });
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: /Открыть в документе/ }).click();
    const tab = await popup;
    await expect(tab.locator(".pdf-sheet mark").first()).toBeInViewport();
    await expect(tab.getByRole("button", { name: "Выбрать страницу, сейчас 2 / 2" })).toHaveText("2 / 2");
    await tab.screenshot({ path: info.outputPath("reader.png"), animations: "disabled" });
    await tab.getByRole("button", { name: "Повернуть вправо" }).click();
    await expect(tab.locator(".pdf-text")).toHaveAttribute("data-main-rotation", "90");
    await expect(tab.locator(".pdf-text mark").first()).toBeInViewport();
    await tab.getByRole("button", { name: "Выбрать страницу" }).click();
    await tab.getByRole("spinbutton").fill("1");
    await tab.getByRole("button", { name: "Перейти", exact: true }).click();
    await expect(tab.locator(".pdf-text")).toContainText("Памятка");
    await expect(tab.locator(".pdf-text mark")).toHaveCount(0);
    await tab.getByRole("button", { name: "Следующая страница" }).click();
    await expect(tab.locator(".pdf-text mark").first()).toBeInViewport();
    await expect
      .poll(async () => (await tab.locator(".pdf-text mark").allTextContents()).join("").replace(/\s/g, ""))
      .toBe(await quote());
    await tab.getByRole("button", { name: "Поиск в документе" }).click();
    await tab.getByRole("searchbox").fill("бесплатна");
    await expect(tab.locator(".pdf-text mark")).toHaveText("бесплатна");
    await tab.close();
    await page.getByRole("button", { name: "Тёмная тема" }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("dialog").locator("mark").first()).toBeInViewport();
    const initial = (await sheet.boundingBox())!.width;
    await page.getByRole("button", { name: "Увеличить масштаб" }).click();
    await expect.poll(async () => (await sheet.boundingBox())!.width).toBeGreaterThan(initial);
    await expect(sheet.locator("mark").first()).toBeInViewport();
    await page.screenshot({ path: info.outputPath("mobile.png"), animations: "disabled" });
    await page.getByRole("tab", { name: "Текст PDF", exact: true }).click();
    await expect(page.getByRole("region", { name: "Текст страницы" }).locator("mark")).toContainText(
      "бесплатна",
    );
  } finally {
    await other.dispose();
    await api.delete("/api/documents/" + id);
  }
  expect((await api.get(url + "/original")).status()).toBe(404);
});

test("a scan without a text layer stays viewable without fabricated citations", async ({ page }) => {
  await page.setContent('<div style="width:300px;height:300px;background:#156a55"></div>');
  const buffer = await page.pdf({ printBackground: true });
  await page.goto("/documents");
  const upload = await page.request.post("/api/documents", {
    multipart: { file: { name: "Скан.pdf", mimeType: "application/pdf", buffer } },
  });
  expect(upload.status()).toBe(201);
  const { id } = await upload.json();
  try {
    await expect
      .poll(async () => (await (await page.request.get("/api/documents/" + id)).json()).document.status, {
        timeout: 15000,
      })
      .toBe("failed");
    await page.goto("/documents/" + id);
    await expect(page.locator(".pdf-sheet canvas")).toBeVisible();
    await expect(page.locator(".pdf-sheet mark")).toHaveCount(0);
    await expect(page.getByText("В файле не нашлось текста")).toBeVisible();
  } finally {
    await page.request.delete("/api/documents/" + id);
  }
});

test("OCR indexes only the scanned page, retrieves it and places citations on the original", async ({
  page,
  playwright,
  baseURL,
}, info) => {
  const buffer = await makeScan(page);
  const api = page.request;
  await page.setViewportSize({ width: 1500, height: 890 });
  await page.goto("/documents");
  const upload = await api.post("/api/documents", {
    multipart: { file: { name: "Памятка.pdf", mimeType: "application/pdf", buffer } },
  });
  expect(upload.status()).toBe(201);
  const { id } = await upload.json();
  const url = "/api/documents/" + id;
  const layer = url + "/ocr?page=2";
  const other = await playwright.request.newContext({ baseURL });
  expect((await other.post("/api/auth/demo")).status()).toBe(200);
  let prompt = "";
  const model = createServer(async (req, res) => {
    let raw = "";
    for await (const part of req) raw += part;
    prompt = JSON.parse(raw).messages[0].content;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const delta of [{ role: "assistant", content: "Запись открыта до 20:00 [1]." }, {}]) {
      res.write(
        "data: " +
          JSON.stringify({
            id: "test",
            model: "fixture",
            object: "chat.completion.chunk",
            created: 1,
            choices: [{ index: 0, delta, finish_reason: delta.content ? null : "stop" }],
          }) +
          "\n\n",
      );
    }
    res.end("data: [DONE]\n\n");
  });
  try {
    await new Promise<void>((resolve, reject) =>
      model.once("error", reject).listen(39117, "127.0.0.1", resolve),
    );
    await expect
      .poll(async () => (await (await api.get(url)).json()).document.status, { timeout: 25000 })
      .toBe("ready");
    const detail = await (await api.get(url)).json();
    expect(detail.ocrPages).toEqual([2]);
    expect(detail.chunks[0].content).toContain("Памятка пациента");
    expect(detail.chunks.at(-1).content).toContain("20:00");
    expect((await other.get(layer)).status()).toBe(404);
    expect((await api.get(url + "/ocr?page=1")).status()).toBe(404);
    const response = await api.get(layer);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const boxes = await response.json();
    expect(boxes.words.some(([word]: string[]) => word.includes("20:00"))).toBe(true);
    await page.goto("/documents/" + id);
    await page.getByRole("button", { name: "Поиск в документе" }).click();
    await page.getByRole("searchbox").fill("регистратура");
    const mark = page.locator(".ocr-layer mark").first();
    await expect(mark).toHaveText(/регистратура/i);
    await expect(mark).toBeInViewport();
    await page.screenshot({ path: info.outputPath("reader.png"), animations: "disabled" });
    await page.getByRole("link", { name: "Спросить по файлу" }).click();
    const question = page.getByRole("textbox");
    await question.fill("Запись открыта?");
    await question.press("Enter");
    await page.getByRole("button", { name: /Источник \[1\]/ }).click({ timeout: 8000 });
    expect(prompt).toContain('page="2"');
    expect(prompt).toContain("20:00");
    await expect(mark).toBeInViewport();
    const selected = () =>
      page.locator(".ocr-layer mark").evaluateAll((els) => els.map((e) => e.textContent).join(" "));
    expect(await selected()).toMatch(/Запись открыта до 20:00/);
    const relative = () =>
      mark.evaluate((el) => {
        const sheet = el.closest(".pdf-sheet")!.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return [
          (box.x + box.width / 2 - sheet.x) / sheet.width,
          (box.y + box.height / 2 - sheet.y) / sheet.height,
        ];
      });
    const [x, y] = await relative();
    expect(y).toBeCloseTo(0.365, 1);
    await page.screenshot({ path: info.outputPath("chat.png"), animations: "disabled" });
    await page.reload();
    await page.getByRole("button", { name: /Источник \[1\]/ }).click();
    await expect(mark).toBeInViewport();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("dialog").locator(".ocr-layer mark").first()).toBeInViewport();
    await page.getByRole("button", { name: "Увеличить масштаб" }).click();
    await expect(page.locator(".pdf-sheet")).toHaveAttribute("aria-busy", "false");
    expect((await relative())[1]).toBeCloseTo(y, 2);
    await page.screenshot({ path: info.outputPath("mobile.png"), animations: "disabled" });
    await page.getByRole("button", { name: "Повернуть вправо" }).click();
    await expect(page.locator(".ocr-layer")).toHaveAttribute("data-main-rotation", "90");
    await expect(mark).toBeInViewport();
    const [rx, ry] = await relative();
    expect(rx).toBeCloseTo(1 - y, 2);
    expect(ry).toBeCloseTo(x, 2);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /Источник \[1\]/ })).toBeFocused();
  } finally {
    model.closeAllConnections();
    model.close();
    await other.dispose();
    await api.delete("/api/documents/" + id);
  }
  expect((await api.get(layer)).status()).toBe(404);
});

test.beforeEach(async ({ page }) => {
  const login = await page.request.post("/api/auth/demo");
  expect(login.status()).toBe(200);
  await page.addInitScript(() => localStorage.setItem("da-llm-provider", "local-qwen"));
});

test("shared history loads more and searches beyond the first page", async ({ page }) => {
  let initial = 0;
  await page.route(/\/api\/chats(\?.*)?$/, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const more = params.has("cursor"),
      search = params.has("q");
    if (!more && !search) initial++;
    const title = search ? "Дальний результат" : more ? "Вторая страница" : "Первая страница";
    return route.fulfill({
      json: {
        chats: [
          {
            externalId: search ? "found" : more ? "second" : "first",
            title,
            updatedAt: new Date().toISOString(),
          },
        ],
        nextCursor: more || search ? null : "next",
      },
    });
  });
  await page.goto("/chat");
  await expect(page.getByRole("button", { name: "Первая страница", exact: true })).toBeVisible();
  expect(initial).toBe(1);
  await page.getByRole("button", { name: "Поиск по истории диалогов" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Показать ещё" }).click();
  await expect(dialog.getByText("Вторая страница", { exact: true })).toBeVisible();
  expect(initial).toBe(1);
  await dialog.getByRole("searchbox").fill("Дальний");
  await expect(dialog.getByText("Дальний результат", { exact: true })).toBeVisible();
});
