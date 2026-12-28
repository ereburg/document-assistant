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

test("мелкая таблица · сумма и название остаются в одной цитате без соседних строк", async ({
  page,
  context,
}) => {
  await page.setContent(
    "<style>@page{size:600px 1200px;margin:0}body{margin:0}img{display:block;width:600px}</style><img>",
  );
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1800;
    canvas.height = 3600;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1800, 3600);
    ctx.fillStyle = "black";
    ctx.font = "24px Arial";
    const rows = [
      ["Услуга", "Объём", "Начислено"],
      ["Освещение", "18,00", "146,80"],
      ["Отопление", "21,50", "582,47"],
      ["Уборка", "10,00", "235,90"],
      ["Ремонт", "12,00", "332,31"],
    ];
    for (const x of [100, 700, 1100, 1600]) ctx.fillRect(x, 300, 3, 303);
    rows.forEach((row, i) => {
      ctx.fillRect(100, 300 + 60 * i, 1500, 3);
      row.forEach((cell, j) => ctx.fillText(cell, [130, 730, 1130][j], 340 + i * 60));
    });
    ctx.fillRect(100, 600, 1500, 3);
    const img = document.querySelector("img")!;
    img.src = canvas.toDataURL();
    await img.decode();
  });
  const buffer = await page.pdf({ printBackground: true, preferCSSPageSize: true });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Готово к работе без сети" })).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("PDF · до").setInputFiles({ name: "table.pdf", mimeType: "application/pdf", buffer });
  await expect(page.locator("select option:checked")).toHaveText("table.pdf");
  await page.getByLabel("Вопрос по PDF").fill("Отопление");
  await page.keyboard.press("Enter");
  await expect(page.locator(".answer")).toContainText(/Отопление.*582[,.]47/);
  await expect(page.locator(".answer")).not.toContainText(/Уборка|Освещение/);
  await expect(page.getByText(/Сверьте числа/)).toBeVisible();
  await page.getByRole("button", { name: "Цитата 1" }).click();
  const mark = page.locator(".ocr-layer mark").filter({ hasText: /582[,.]47/ });
  await expect(mark).toBeVisible();
  const box = (await page.locator(".sheet canvas").boundingBox())!;
  const cell = (await mark.boundingBox())!;
  expect((cell.y + cell.height / 2 - box.y) / box.height).toBeCloseTo(450 / 3600, 2);
  expect((cell.x - box.x) / box.width).toBeCloseTo(1130 / 1800, 1);
});
