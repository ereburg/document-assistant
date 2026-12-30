import { startDownload } from "./download-test";
import { test, expect } from "@playwright/test";
import { makeScan } from "../../e2e/scan";

test("новый скан, поиск, подсветка и восстановление без сети", async ({ page, context, baseURL }) => {
  const scan = await makeScan(page);
  const violations: string[] = [];
  context.on("request", (r) => {
    const url = new URL(r.url());
    if (
      url.protocol.startsWith("http") &&
      (url.origin !== baseURL || r.method() !== "GET" || url.pathname.startsWith("/api"))
    )
      violations.push(r.url());
  });
  page.on("pageerror", (error) => violations.push(error.message));
  const cdp = await context.newCDPSession(page);
  const heap = async () => Math.round((await cdp.send("Runtime.getHeapUsage")).usedSize / 1024 / 1024);
  await page.goto("/");
  await startDownload(page);
  await expect(page.getByRole("button", { name: "Доступно офлайн" })).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();

  const input = page.getByLabel("PDF · до");
  await expect(input).toBeEnabled();
  const before = await heap();
  const start = Date.now();
  await input.setInputFiles({ name: "новый.pdf", mimeType: "application/pdf", buffer: scan });
  await expect(page.getByRole("combobox").locator("option:checked")).toHaveText("новый.pdf", {
    timeout: 60000,
  });
  console.log({ ingestMs: Date.now() - start, mainHeapMiBBefore: before, mainHeapMiBAfter: await heap() });
  const ask = async (q: string) => {
    await page.getByLabel("Вопрос по PDF").fill(q);
    await page.getByRole("button", { name: "Найти ответ" }).click();
  };
  await ask("Памятка пациента");
  await page.getByRole("button", { name: /новый.pdf Страница 1 из/ }).click();
  await expect(page.locator(".pdf-text mark").first()).toBeInViewport();
  await ask("Какой телефон?");
  await expect(page.getByText(/Совпадений не найдено/)).toBeVisible();
  const checkPosition = async () => {
    const mark = page.locator(".ocr-layer mark").filter({ hasText: "20:00" });
    await expect(mark).toBeInViewport();
    // makeScan draws the time on a 1500 × 2000 bitmap at baseline y=750.
    const position = await mark.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const canvas = el.closest(".paper")!.querySelector("canvas")!.getBoundingClientRect();
      return { x: (box.left - canvas.left) / canvas.width, y: (box.bottom - canvas.top) / canvas.height };
    });
    expect(position.y).toBeCloseTo(750 / 2000, 2);
    expect(position.x).toBeGreaterThan(0.3);
    expect(position.x).toBeLessThan(0.5);
  };
  await ask("До скольки открыта запись?");
  await expect(page.locator(".answer").last()).toContainText("20:00");
  await page
    .getByRole("button", { name: /новый.pdf Страница 2 из/ })
    .last()
    .click();
  await checkPosition();
  await expect(page.getByText("2 / 2 · OCR")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await ask("Запись открыта?");
  await page
    .getByRole("button", { name: /новый.pdf Страница 2 из/ })
    .last()
    .click();
  await checkPosition();
  await page.getByRole("button", { name: "Увеличить" }).click();
  const rotated = page.locator(".ocr-layer mark").filter({ hasText: "20:00" });
  const center = () =>
    rotated.evaluate((el) => {
      const rect = el.closest(".paper")!.querySelector("canvas")!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return [
        (box.left + box.width / 2 - rect.x) / rect.width,
        (box.top + box.height / 2 - rect.y) / rect.height,
      ];
    });
  const [x, y] = await center();
  for (const [left, top] of [
    [1 - y, x],
    [1 - x, 1 - y],
    [y, 1 - x],
    [x, y],
  ]) {
    await page.getByRole("button", { name: "Повернуть вправо" }).click();
    await expect
      .poll(async () => {
        const [cx, cy] = await center();
        return Math.hypot(cx - left, cy - top);
      })
      .toBeLessThan(0.003);
    await expect(rotated).toBeInViewport();
  }
  await checkPosition();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByText("Вернуться к ответу").click();
  await input.setInputFiles({ name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.from("broken") });
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("combobox").locator("option:checked")).toHaveText("новый.pdf");
  await page.getByRole("button", { name: "Скрыть ошибку" }).click();
  await page.getByRole("button", { name: "Меню" }).click();
  await page.getByRole("button", { name: /^Документы/ }).click();
  const actions = page.getByRole("button", { name: "Действия с файлом «новый.pdf»" });
  await actions.click();
  await page.getByRole("menuitem", { name: "Удалить" }).click();
  await page.getByRole("button", { name: "Отмена" }).click();
  await expect(actions).toBeFocused();
  await actions.press("ArrowUp");
  await page.getByRole("menuitem", { name: "Удалить" }).press("Enter");
  await page.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Найдите ответ в PDF" })).toBeVisible();
  await expect(page.getByLabel("Вопрос по PDF")).toHaveCount(0);
  await page.reload();
  await expect(input).toBeEnabled();
  await expect(page.getByLabel("Вопрос по PDF")).toHaveCount(0);
  expect(violations).toEqual([]);
});
