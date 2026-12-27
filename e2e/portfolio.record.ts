import { expect, test, type Locator } from "@playwright/test";

import { mkdir, readFile } from "node:fs/promises";

test("record a document question and check its source", async ({ browser, baseURL }) => {
  const output = ".cache/portfolio";
  await mkdir(output, { recursive: true });
  const scan = await readFile("eval/demo/results.pdf");

  const viewport = { width: 1440, height: 900 };
  const context = await browser.newContext({
    baseURL,
    viewport,
    locale: "ru-RU",
    colorScheme: "light",
    recordVideo: { dir: output + "/raw", size: viewport },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  await page.route("**/api/chat", (route) =>
    route.request().postDataJSON().provider === "demo" ? route.continue() : route.abort(),
  );
  const video = page.video()!;
  const button = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  const wait = (ms: number) => page.waitForTimeout(ms);
  const shot = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await wait(450);
    await page.screenshot({ path: output + "/" + name + ".png", caret: "hide" });
  };
  const click = async (el: Locator) => {
    await el.hover();
    await wait(480);
    await el.click();
  };
  const title = "Выдача анализов.pdf";
  try {
    await page.goto("/login");
    await button("Попробовать демо").waitFor();
    await wait(1100);
    await shot("login");
    await wait(1200);
    await click(button("Попробовать демо"));
    await expect(page.getByText("5 вопросов к ИИ в день", { exact: true })).toBeVisible();
    await shot("intro-light");
    await wait(1350);
    await click(button("Показать за 3 шага"));
    for (let i = 1; i <= 3; i++) {
      await expect(page.locator(".tour-panel")).toContainText(i + " ИЗ 3");
      await page.mouse.move(8, 8);
      if (i === 2) await shot("tour-light");
      await wait(1700);
      if (i < 3) await click(button(/Далее/));
    }
    await page.keyboard.press("Escape");
    const input = page.getByRole("textbox", { name: "Вопрос по документам" });
    await input.waitFor();
    await shot("chat-empty-light");
    await click(button(/Вопросы к ИИ/));
    await expect(page.getByText("Осталось 5 из 5")).toBeVisible();
    await shot("quota-light");
    await wait(2200);
    await page.keyboard.press("Escape");
    await click(page.getByRole("link", { name: "Документы", exact: true }));
    const upload = button("Загрузить файл");
    await upload.waitFor();
    await wait(1200);
    const chooser = page.waitForEvent("filechooser");
    await click(upload);
    await (await chooser).setFiles({ name: title, mimeType: "application/pdf", buffer: scan });
    const item = page.locator(".file-item").filter({ hasText: title });
    await expect(item.getByText("Готов", { exact: true })).toBeVisible({ timeout: 25000 });
    await page.mouse.move(8, 8);
    await expect(page.getByRole("dialog", { name: "Файл загружен" })).toBeHidden();
    await shot("documents-light");
    await wait(1700);
    await click(button(/Действия с файлом «Выдача анализов/));
    await wait(640);
    await click(page.getByRole("menuitem", { name: "Спросить по файлу" }));
    await expect(button("Выбрать документы")).toContainText(/Выбрано *1/);
    await click(page.getByRole("combobox", { name: "Провайдер" }));
    await expect(page.getByRole("option", { name: "Умный" })).toBeVisible();
    await shot("modes-light");
    await wait(2200);
    await click(page.getByRole("option", { name: "Демо" }));
    await click(input);
    await input.pressSequentially("Где получить результаты анализов?", { delay: 85 });
    await wait(1200);
    const response = page.waitForResponse("**/api/chat");
    await click(button("Спросить"));
    const answer = await response;
    expect(answer.ok()).toBe(true);
    expect(answer.request().postDataJSON().provider).toBe("demo");
    const id = answer.request().postDataJSON().id;
    const citation = button(/Источник \[1\]/).first();
    await expect(citation).toBeVisible();
    await button("Спросить").waitFor();
    await page.mouse.move(8, 8);
    await expect(page.locator(".quote-card").first()).toContainText("214");
    await expect(page.locator(".quote-card").first()).toContainText(title);
    await shot("chat-answer-light");
    await wait(2500);
    await click(citation);
    const mark = page.locator(".ocr-layer mark").first();
    await expect(mark).toBeInViewport();
    await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" }).first()).toBeVisible();
    await page.mouse.move(8, 8);
    await shot("chat-source-light");
    await wait(4000);
    await click(button("Увеличить масштаб"));
    await expect(mark).toBeInViewport();
    await wait(3300);
    const state = await context.storageState();
    await page.close();
    await video.saveAs(output + "/context.webm");
    await video.delete();
    const extra = await browser.newContext({
      baseURL,
      storageState: state,
      viewport,
      locale: "ru-RU",
      colorScheme: "light",
    });
    try {
      const tab = await extra.newPage();
      const capture = async (name: string) => {
        await tab.evaluate(() => document.fonts.ready);
        await tab.waitForTimeout(650);
        await tab.screenshot({ path: output + "/" + name + ".png", caret: "hide" });
      };
      await tab.goto("/chat/" + id);
      const cite = tab.getByRole("button", { name: /Источник \[1\]/ }).first();
      await cite.waitFor();
      await tab.getByRole("button", { name: "Тёмная тема" }).click();
      await tab.mouse.move(0, 0);
      await capture("chat-answer-dark");
      await cite.click();
      await expect(tab.locator(".ocr-layer mark").filter({ hasText: "214" }).first()).toBeInViewport();
      await capture("chat-source-dark");
      await tab.keyboard.press("Escape");
      await tab.getByRole("button", { name: "Светлая тема" }).click();
      await tab.goto("/expenses");
      await tab
        .getByText(/Сегодня/)
        .first()
        .waitFor();
      await capture("expenses-light");
      await tab.setViewportSize({ width: 390, height: 844 });
      await tab.goto("/documents");
      await tab.getByText(title, { exact: true }).first().waitFor();
      await capture("documents-mobile");
      await tab.goto("/chat/" + id);
      await cite.waitFor();
      await capture("chat-answer-mobile");
      await cite.click();
      await expect(tab.locator(".ocr-layer mark").first()).toBeInViewport();
      await capture("chat-source-mobile");
      await tab.evaluate(() => sessionStorage.clear());
      await tab.goto("/chat");
      await tab.getByRole("heading", { name: "Спросите по документам" }).waitFor();
      await capture("chat-empty-mobile");
      await tab.getByRole("combobox", { name: "Провайдер" }).click();
      await tab.getByRole("option", { name: "Авто", exact: true }).click();
      await tab.getByRole("button", { name: /Вопросы к ИИ/ }).click();
      await expect(tab.getByText("Осталось 5 из 5")).toBeVisible();
      await capture("quota-mobile");
    } finally {
      await extra.close();
    }
  } finally {
    await context.close();
  }
});
