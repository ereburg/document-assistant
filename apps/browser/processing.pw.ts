import { test, expect } from "@playwright/test";
import { makeScan } from "../../e2e/scan";
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
test("отмена, повтор и два скана с текстовой нумерацией на узком экране", async ({ page, context }) => {
  await makeScan(page);
  await page.evaluate(() => {
    const scan = document.querySelectorAll("section")[1];
    scan.style.position = "relative";
    scan.insertAdjacentHTML(
      "beforeend",
      '<span style="position:absolute;bottom:40px;left:100px">Страница 2</span>',
    );
    document.body.append(scan.cloneNode(true));
  });
  const buffer = await page.pdf({ printBackground: true, preferCSSPageSize: true });
  const failures: string[] = [];
  page.on("pageerror", (e) => failures.push(e.message));
  let workers = 0;
  page.on("worker", (w) => {
    if (w.url().endsWith("ocr/worker.min.js")) workers++;
  });
  const session = await context.newCDPSession(page);
  const heap = async () => Math.round((await session.send("Runtime.getHeapUsage")).usedSize / 1048576);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Готово к работе без сети" })).toBeVisible();
  await context.setOffline(true);
  const input = page.getByLabel("PDF · до");
  await input.setInputFiles({ name: "Смешанный.pdf", mimeType: "application/pdf", buffer });
  await expect(page.getByText(/Распознавание · 2/)).toBeVisible();
  await page.getByRole("button", { name: "Отменить" }).click();
  await expect(page.getByRole("alert")).toContainText("не сохранён");
  await expect(page.locator(".intro")).toBeVisible();
  const before = await heap();
  const started = Date.now();
  // A fast recognition pass can finish between two Playwright visibility polls.
  const progress = await page.evaluateHandle(() => {
    const pages = new Set<number>();
    const observer = new MutationObserver(() => {
      const status = document.querySelector(".toast[role=status]")?.textContent;
      const match = status?.match(/Распознавание · (\d+)/);
      if (match) pages.add(Number(match[1]));
    });
    observer.observe(document.body, { subtree: true, characterData: true, childList: true });
    return { pages, observer };
  });
  const previous = workers;
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect(page.getByRole("combobox").locator("option:checked")).toHaveText("Смешанный.pdf", {
    timeout: 60000,
  });
  console.log({
    mobileWidth: 390,
    ingestMs: Date.now() - started,
    beforeMiB: before,
    afterMiB: await heap(),
  });
  expect(
    await progress.evaluate(({ pages, observer }) => {
      observer.disconnect();
      return [...pages];
    }),
  ).toEqual([2, 3]);
  await progress.dispose();
  expect(workers - previous).toBe(1);
  await page.getByLabel("Вопрос по PDF").fill("Запись открыта?");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Цитата 1" }).click();
  await expect(page.getByText("2 / 3 · OCR")).toBeVisible();
  await expect(page.locator(".ocr-layer mark").filter({ hasText: "20:00" })).toBeVisible();
  await page.getByRole("button", { name: "Следующая страница" }).click();
  await expect(page.getByText("3 / 3 · OCR")).toBeVisible();
  await expect(page.locator(".ocr-layer")).toBeVisible();
  expect(failures).toEqual([]);
});

test("мобильный профиль · верхняя граница очереди и отказ при превышении", async ({ page, context }) => {
  await makeScan(page);
  await page.evaluate(() => {
    const scan = document.querySelectorAll("section")[1];
    document.querySelector("section")!.remove();
    for (let n = 1; n < 10; n++) document.body.append(scan.cloneNode(true));
  });
  const ten = await page.pdf({ printBackground: true, preferCSSPageSize: true });
  await page.evaluate(() => document.body.append(document.querySelector("section")!.cloneNode(true)));
  const eleven = await page.pdf({ printBackground: true, preferCSSPageSize: true });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Готово к работе без сети" })).toBeVisible();
  await context.setOffline(true);
  const input = page.getByLabel("PDF · до");
  await input.setInputFiles({ name: "11.pdf", mimeType: "application/pdf", buffer: eleven });
  await expect(page.getByRole("alert")).toContainText("до 10 страниц");
  await expect(page.locator(".intro")).toBeVisible();
  const session = await context.newCDPSession(page);
  const heap = async () => Math.round((await session.send("Runtime.getHeapUsage")).usedSize / 1048576);
  const before = await heap();
  let peak = before;
  const started = Date.now();
  const sample = setInterval(
    () =>
      void heap().then((value) => {
        peak = Math.max(value, peak);
      }),
    100,
  );
  try {
    await input.setInputFiles({ name: "10.pdf", mimeType: "application/pdf", buffer: ten });
    await expect(page.getByRole("combobox").locator("option:checked")).toHaveText("10.pdf", {
      timeout: 75000,
    });
  } finally {
    clearInterval(sample);
  }
  console.log({
    scans: 10,
    bytes: ten.length,
    ingestMs: Date.now() - started,
    beforeMiB: before,
    sampledMainHeapPeakMiB: peak,
    afterMiB: await heap(),
  });
});
