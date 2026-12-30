import { scopeButton, scopeFiles, selectFile } from "./scope-test";
import { startDownload } from "./download-test";
import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { resolve } from "node:path";

const assets = new Set([
  "/",
  ...readdirSync(".cache/browser", { recursive: true, encoding: "utf8" }).map(
    (path) => "/" + path.replaceAll("\\", "/"),
  ),
]);
const ready = "Доступно офлайн";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("Область поиска занимает ширину подписи и оставляет место перед отправкой", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await button(page, "Открыть пример").click();
  const form = page.locator("main form");
  const scope = scopeButton(page);
  await expect(scope).toHaveCount(1);
  await expect(form.getByRole("combobox")).toHaveCount(0);
  await expect(scope).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const send = form.getByRole("button", { name: "Найти ответ" });
  const short = (await scope.boundingBox())!;
  const initial = (await send.boundingBox())!;
  expect(initial.x - short.x - short.width).toBeGreaterThanOrEqual(24);
  await selectFile(page, "Памятка пациента.pdf");
  await expect(scope).toHaveText("Памятка пациента.pdf");
  const long = (await scope.boundingBox())!;
  expect(long.width).toBeGreaterThan(short.width);
  expect(initial.x - long.x - long.width).toBeGreaterThanOrEqual(15.9);
  expect((await send.boundingBox())!.x).toBeCloseTo(initial.x);
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
  [844, 390],
]) {
  test("Короткий экран · виден ответ на вопрос примера · " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light", reducedMotion: "reduce" });
    await page.goto("/");
    await button(page, "Открыть пример").click();
    const answer = page.locator(".answer").first();
    await expect(answer).toContainText("214");
    await expect(answer).toBeInViewport({ ratio: 0.98 });
    const composer = page.locator("main form");
    await expect(composer).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(composer).toHaveCSS("box-shadow", "none");
    if (width === 320) {
      const source = page.locator(".quote").first();
      await expect(source).toBeInViewport({ ratio: 1 });
      const card = (await source.boundingBox())!;
      expect((await composer.boundingBox())!.y - card.y - card.height).toBeGreaterThanOrEqual(8);
    }
    expect((await scopeButton(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    if (height < 500) {
      await button(page, "Другие примеры").click();
      await page.getByRole("button", { name: /Три документа/ }).click();
      await expect(answer.locator(".cite")).toHaveCount(3);
      await expect(answer).toBeInViewport({ ratio: 1 });
      await button(page, "Меню").click();
      await expect(page.locator("dialog[open] .kui-sidebar-scroll")).toHaveCSS("overflow-y", "visible");
      await button(page, "Настройки").click();
      await expect(page.getByRole("dialog", { name: "Настройки" })).toBeVisible();
    }
  });
}
async function audit(page: Page, view: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    );
  });
  expect
    .soft(await page.evaluate(() => document.documentElement.scrollWidth), view)
    .toBeLessThanOrEqual(page.viewportSize()!.width);
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect
    .soft(
      result.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
      view,
    )
    .toEqual([]);
}

test("явный выбор светлой темы при тёмной системной теме", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await startDownload(page);
  await expect(button(page, ready)).toBeVisible();
  // Safari's Adaptive Dark Mode can change painted colors without changing computed RGB values.
  await expect(page.locator('head meta[name="color-scheme"]')).toHaveAttribute("content", "light dark");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light dark");
  const frame = page.locator(".web.frame");
  await expect(frame).toHaveCSS("background-color", "rgb(21, 23, 22)");
  await button(page, "Сменить тему").click();
  await expect(frame).toHaveCSS("background-color", "rgb(255, 255, 255)");
  // Wait for the preference transaction to commit before interrupting the page.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean | undefined>((resolve, reject) => {
            const open = indexedDB.open("context-browser-poc");
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const read = db.transaction("settings").objectStore("settings").get("preferences");
              read.onsuccess = () => resolve(read.result?.dark);
              read.onerror = () => reject(read.error);
              db.close();
            };
          }),
      ),
    )
    .toBe(false);
  await page.reload();
  await expect(button(page, ready)).toBeVisible();
  await expect(frame).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

for (const [colorScheme, width, height] of [
  ["dark", 320, 568],
  ["dark", 568, 320],
  ["light", 390, 844],
  ["light", 1360, 844],
] as const) {
  test(`демотур отделяет подсказку от фона и не закрывает цель · ${colorScheme} ${width}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await page.goto("/");
    if (width < 900) await button(page, "Меню").click();
    await button(page, "Как это работает").click();
    const tip = page.getByRole("dialog", { name: "Как работает поиск" });
    for (const [index, selector] of [".actions", "form", ".quote"].entries()) {
      await expect(tip).toContainText(`Шаг ${index + 1} из 3`);
      const target = page.locator(selector);
      await page.evaluate(() => document.fonts.ready);
      await expect(tip).toBeInViewport({ ratio: 1 });
      await expect(target).toBeInViewport({ ratio: 1 });
      await expect(target).not.toHaveCSS("box-shadow", "none");
      expect(await tip.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      const a = (await tip.boundingBox())!;
      const b = (await target.boundingBox())!;
      expect(Math.max(b.y - a.y - a.height, a.y - b.y - b.height)).toBeGreaterThanOrEqual(10);
      if (colorScheme === "dark" && index === 0) {
        // Text checks alone miss the case where the panel blends into the page.
        const contrast = await tip.evaluate((el) => {
          function luminance(rgb: string) {
            const [r, g, b] = rgb.match(/\d+/g)!.map((n) => {
              const v = Number(n) / 255;
              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          }
          const style = getComputedStyle(el);
          if (!parseFloat(style.borderTopWidth)) return 1;
          return (luminance(style.borderTopColor) + 0.05) / (luminance(style.backgroundColor) + 0.05);
        });
        expect(contrast).toBeGreaterThanOrEqual(3);
      }
      if (index < 2) await button(page, "Далее").click();
    }
    await button(page, "Пропустить").click();
    await expect(tip).toBeHidden();
    await expect(page.locator(".web")).not.toHaveClass(/guide/);
  });
}

for (const width of [1360, 320]) {
  test("темы, доступность и клавиатура · " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.goto("/");
    await startDownload(page);
    await expect(button(page, ready)).toBeVisible();
    for (const theme of ["light", "dark"]) {
      await expect(page.locator(".web")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark)/);
      await audit(page, theme + " start");
      await button(page, "Сменить тему").click();
    }
    await button(page, "Открыть пример").focus();
    await page.keyboard.press("Enter");
    await expect(button(page, "Цитата 1")).toBeVisible();
    await expect(page.locator("article")).toHaveCount(0);
    await expect(page.locator(".source-thumb canvas")).toBeVisible();
    await expect(page.locator(".quote")).not.toContainText("214");
    await button(page, "Показать контекст").press("Enter");
    await expect(button(page, "Скрыть контекст")).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".neighbor").first()).toHaveText("Выдача результатов.");
    await expect(page.locator(".neighbor").last()).toContainText("Для получения бумажной копии");
    await audit(page, "expanded context");
    await button(page, "Скрыть контекст").press("Space");
    await expect(button(page, "Показать контекст")).toHaveAttribute("aria-expanded", "false");
    await button(page, "Цитата 1").press("Enter");
    await expect(page.locator(".ocr-layer mark").first()).toBeVisible();
    await audit(page, "reader");
    await page.getByRole("region", { name: "Содержимое документа" }).focus();
    await expect(page.locator(".sheet")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(button(page, "Цитата 1")).toBeVisible();
    for (const theme of ["light", "dark"]) {
      await audit(page, theme + " chat");
      await button(page, "Другие примеры").click();
      await audit(page, theme + " examples");
      await page.keyboard.press("Escape");
      await expect(button(page, "Другие примеры")).toBeFocused();
      if (theme === "dark") {
        await button(page, "Цитата 1").click();
        await expect(page.locator(".ocr-layer mark").first()).toBeVisible();
        await audit(page, "dark reader");
        await page.keyboard.press("Escape");
      }
      await button(page, "Сменить тему").click();
    }
    await button(page, ready).click();
    await audit(page, "storage");
    await button(page, "Сменить тему").click();
    await audit(page, "dark storage");
  });
}

for (const width of [1360, 390]) {
  test(
    "первый визит · от примера к собственному скану без сети · " + width,
    async ({ page, context, browserName }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
      const start = Date.now();
      await page.goto("/");
      const example = button(page, "Открыть пример");
      if (width === 390) await example.click();
      else {
        // The page is inert while IndexedDB opens.
        await expect(page.locator("main:not([inert])")).toBeVisible();
        await example.focus();
        await expect(example).toBeFocused();
        await page.keyboard.press("Enter");
      }
      await expect(page.locator(".answer")).toContainText("214");
      await expect(page.locator("article")).toHaveCount(0);
      await button(page, "Цитата 1").click();
      const mark = (value: string) => page.locator(".ocr-layer mark").filter({ hasText: value });
      await expect(mark("214")).toBeInViewport();
      const first = Date.now() - start;
      await button(page, "Вернуться к ответу").click();
      await startDownload(page);
      await expect(button(page, ready)).toBeVisible();
      await context.setOffline(true);
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        button(page, "Добавить PDF").click(),
      ]);
      // This two-page scan is not one of the files shipped in the PWA.
      await chooser.setFiles(resolve("docs/sample.pdf"));
      await expect(scopeButton(page)).toHaveText("sample.pdf", {
        timeout: 45000,
      });
      await page.getByLabel("Вопрос по PDF").fill("До скольки открыта запись?");
      await page.keyboard.press("Enter");
      await expect(page.locator(".message").last().locator(".source-thumb canvas")).toBeVisible();
      await page.getByRole("button", { name: /sample\.pdf Страница 2 из/ }).click();
      await expect(mark("20:00")).toBeInViewport();
      await page.getByRole("tab", { name: "Распознанный текст", exact: true }).click();
      await expect(page.locator(".transcript mark")).toContainText("20:00");
      await button(page, "Вернуться к ответу").click();
      expect(await scopeFiles(page)).toHaveLength(1);
      if (width === 390) await button(page, "Меню").click();
      await button(page, "Примеры").click();
      await expect(page.locator(".answer")).toContainText("214");
      if (width === 390) await button(page, "Меню").click();
      await page.getByRole("button", { name: /^Документы/ }).click();
      await button(page, "Сбросить примеры").click();
      await button(page, "Отмена").click();
      await expect(page.locator(".file")).toHaveCount(3);
      await button(page, "Сбросить примеры").click();
      await button(page, "Сбросить").click();
      await expect(page.locator(".answer")).toContainText("20:00");
      await page.reload();
      await button(page, "Цитата 1").click();
      await page.getByRole("tab", { name: "Распознанный текст", exact: true }).click();
      await expect(page.locator(".transcript mark")).toContainText("20:00");
      await button(page, "Вернуться к ответу").click();
      if (width === 390) await button(page, "Меню").click();
      await button(page, "Примеры").click();
      await expect(button(page, "Выбрать пример")).toBeVisible();
      await expect(page.locator(".file")).toHaveCount(0);
      console.log({ browserName, width, exampleMs: first, bothScansMs: Date.now() - start });
      expect(first).toBeLessThan(30000);
    },
  );
}

test("приватность · новый скан, поиск, офлайн-перезапуск", async ({ page, browser, context, baseURL }) => {
  const violations: string[] = [];
  const seen = new Set<string>();
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "blob:" || url.protocol === "data:") return;
    seen.add(url.pathname);
    if (
      url.origin !== baseURL ||
      !assets.has(decodeURIComponent(url.pathname)) ||
      url.search ||
      request.method() !== "GET" ||
      request.postDataBuffer()
    )
      violations.push(request.method() + " " + url.pathname);
  });
  page.on("websocket", () => violations.push("websocket"));
  page.on("pageerror", (error) => violations.push(error.message));
  expect(JSON.parse(readFileSync(".cache/browser/resources.json", "utf8")).bytes).toBeLessThan(
    25 * 1024 * 1024,
  );
  const scripts = [...assets].filter((p) => p.startsWith("/assets/") && p.endsWith(".js"));
  expect(scripts.length).toBeGreaterThan(0);
  const scriptBytes = scripts.reduce(
    (sum, p) => sum + gzipSync(readFileSync(".cache/browser" + p)).length,
    0,
  );
  expect(scriptBytes).toBeLessThan(320 * 1024);
  const start = Date.now();
  await page.goto("/");
  await startDownload(page);
  await expect(button(page, ready)).toBeVisible();
  const installed = Date.now();
  await page.getByLabel("PDF · до").setInputFiles({
    name: "local-only-7219.pdf",
    mimeType: "application/pdf",
    buffer: readFileSync(resolve("eval/demo/results.pdf")),
  });
  await expect(scopeButton(page)).toHaveText("local-only-7219.pdf", {
    timeout: 45000,
  });
  const indexed = Date.now();
  await page.getByLabel("Вопрос по PDF").fill("Где получить результаты анализов?");
  await page.keyboard.press("Enter");
  await expect(page.locator(".answer")).toContainText("214");
  await context.setOffline(true);
  await page.reload();
  await button(page, "Цитата 1").click();
  await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" })).toBeVisible();
  console.log({
    engine: browser.version(),
    readyMs: installed - start,
    ocrMs: indexed - installed,
    paths: seen.size,
    scriptBytes,
  });
  expect(violations).toEqual([]);
});

test("телефон · фон Safari, чат, фокус после отправки и история", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  for (const [hex, rgb] of [
    ["#151716", "rgb(21, 23, 22)"],
    ["#ffffff", "rgb(255, 255, 255)"],
  ]) {
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", hex);
    for (const node of ["html", "body", "#root", ".web.frame"])
      await expect(page.locator(node)).toHaveCSS("background-color", rgb);
    await button(page, "Сменить тему").click();
  }
  const offline = button(page, "Офлайн-режим");
  await offline.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Подготовить офлайн-режим");
  await offline.click();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await audit(page, "предупреждение");
  await page.screenshot({ path: ".cache/screens/390prompt-dark.png", animations: "disabled" });
  await button(page, "Позже").click();
  await button(page, "Открыть пример").click();
  await expect(page.locator(".answer")).toContainText("214");
  await expect(page.locator("article")).toHaveCount(0);
  const input = page.getByLabel("Вопрос по PDF");
  await expect(input).not.toBeFocused();
  for (const send of ["enter", "button"]) {
    await input.fill("Где получить результаты анализов?");
    await expect(input).toHaveCSS("outline-style", "none");
    await expect(page.locator("form")).toHaveCSS("border-top-color", "rgb(183, 239, 150)");
    if (send === "enter") await input.press("Enter");
    else await button(page, "Найти ответ").click();
    await expect(input).toHaveValue("");
    await expect(input).not.toBeFocused();
    await expect(page.locator("form")).toHaveCSS("border-top-color", "rgb(48, 53, 49)");
  }
  await expect(page.locator(".answer")).toHaveCount(3);
  await page.screenshot({ path: ".cache/screens/390sent-dark.png", animations: "disabled" });
  await button(page, "Меню").click();
  await expect(page.getByText("История диалогов")).toBeVisible();
  await expect(page.getByText(/^(Диалоги|Недавние)$/)).toHaveCount(0);
  await expect(page.locator(".history [aria-current=page]")).toHaveCount(1);
});

test("выбор PDF · отмена не загружает пакет, подтверждение запускает обработку", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(page.locator("main:not([inert])")).toBeVisible();
  const file = page.getByLabel("PDF · до");
  await file.setInputFiles("eval/demo/receipt.pdf");
  const modal = page.getByRole("dialog");
  await expect(modal).toContainText("Ваш PDF останется на устройстве");
  await expect(modal).toContainText("16 МБ");
  await audit(page, "предупреждение при добавлении PDF");
  await button(page, "Отмена").click();
  await expect(modal).toHaveCount(0);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  await file.setInputFiles("eval/demo/receipt.pdf");
  await modal.getByRole("button", { name: /^Скачать ·/ }).click();
  await expect(scopeButton(page)).toHaveText("receipt.pdf");
  await expect(page.getByLabel("Вопрос по PDF")).not.toBeFocused();
});

test("две квитанции · выбор, проверка и смена источника без сети", async ({ page, context, browserName }) => {
  const width = browserName === "chromium" ? 1360 : 390;
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
  await page.goto("/");
  await startDownload(page);
  await expect(button(page, ready)).toBeVisible();
  await context.setOffline(true);
  await button(page, "Открыть пример").click();
  await button(page, "Другие примеры").click();
  await page.getByRole("button", { name: /Две квитанции/ }).click();
  const options = page.locator(".choice");
  await expect(options).toHaveCount(2);
  await expect(page.locator(".choice-list")).toContainText("3 480");
  await expect(page.locator(".choice-list")).toContainText("4 120");
  await expect(button(page, "Копировать")).toHaveCount(0);
  await audit(page, "choice");
  const scope = scopeButton(page);
  await expect(scope).toHaveText("Все примеры");
  await page.reload();
  const october = options.filter({ hasText: "4 120" });
  await october.locator(".quote").press("Enter");
  await expect(page.locator("article mark").filter({ hasText: "4 120" })).toBeInViewport();
  await button(page, "Вернуться к ответу").click();
  await october.locator(".pick").press("Enter");
  await expect(scope).toHaveText("Квитанция за октябрь.pdf");
  await expect(page.locator(".source-combined")).toBeFocused();
  await expect(page.locator(".answer")).toContainText("4 120");
  await page.reload();
  await expect(scope).toHaveText("Квитанция за октябрь.pdf");
  await button(page, "Все варианты · 2").click();
  await expect(scope).toHaveText("Все примеры");
  await expect(options.first().locator(".pick")).toBeFocused();
  await options.filter({ hasText: "3 480" }).locator(".pick").click();
  await expect(scope).toHaveText("Квитанция за сентябрь.pdf");
  await expect(page.locator(".answer")).toContainText("3 480");
  const input = page.getByLabel("Вопрос по PDF");
  await input.fill("Телефон коворкинга?");
  await input.press("Enter");
  await expect(page.locator(".no-match")).toContainText("Квитанция за сентябрь.pdf");
  await button(page, "Изменить вопрос").click();
  await expect(input).toHaveValue("Телефон коворкинга?");
  await expect(input).toBeFocused();
  await input.fill("Сколько стоит печать?");
  await input.press("Enter");
  await expect(page.locator(".answer").last()).toContainText("80 ₽");
});

test("OCR · сверка, смена страницы, адаптив, копирование и возврат", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    });
  });
  const click = (name: string) => button(page, name).click();
  await page.goto("/");
  await click("Открыть пример");
  await click("Цитата 1");
  await expect(page.locator(".ocr-layer mark").first()).toBeInViewport();
  await click("Увеличить");
  await page.getByRole("tab", { name: "Рядом", exact: true }).click();
  await expect(page.locator(".transcript mark")).toBeInViewport();
  await expect(page.locator(".ocr-layer mark").first()).toBeInViewport();
  await audit(page, "compare");
  await click("Скопировать текст страницы");
  await expect(page.locator(".text-info")).toContainText("Скопировано");
  const text = JSON.parse(readFileSync("eval/demo/results.json", "utf8")).pages[1].text;
  await expect(page.locator("body")).toHaveAttribute("data-copied", text);
  await page.setViewportSize({ width: 320, height: 680 });
  await expect(page.getByRole("tab", { name: "Рядом", exact: true })).toHaveCount(0);
  await expect(page.locator(".sheet")).toBeHidden();
  await click("Предыдущая страница");
  await expect(page.locator(".text-info")).toContainText("Текст PDF");
  await expect(page.locator(".transcript")).toContainText("Справочник");
  await expect(page.locator(".transcript mark")).toHaveCount(0);
  await expect(page.locator(".text-info")).not.toContainText("Скопировано");
  await expect(page.locator(".paper canvas")).toHaveCount(0);
  await click("К цитате");
  await expect(page.getByRole("tab", { name: "Распознанный текст" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator(".transcript mark")).toBeInViewport();
  await audit(page, "mobile OCR");
  await page.getByRole("tab", { name: "Оригинал", exact: true }).click();
  await expect(page.locator(".tools")).toContainText("110%");
  await expect(page.locator(".ocr-layer mark").first()).toBeInViewport();
  await click("Вернуться к ответу");
  await expect(button(page, "Цитата 1")).toBeFocused();
});

for (const width of [320, 1280]) {
  test("OCR · возврат к раннему ответу с черновиком · " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 680 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light", reducedMotion: "reduce" });
    await page.goto("/");
    await button(page, "Открыть пример").click();
    await expect(page.locator(".answer")).toContainText("214");
    const input = page.getByLabel("Вопрос по PDF");
    for (let i = 0; i < 3; i++) {
      await input.fill("Где получить результаты анализов?");
      await input.press("Enter");
      await expect(page.locator(".quote")).toHaveCount(i + 2);
    }
    await input.fill("Черновик следующего вопроса");
    const card = page.locator(".quote").nth(1);
    await card.evaluate((node) => node.scrollIntoView({ block: "center" }));
    await expect(card).toBeInViewport({ ratio: 1 });
    const scroll = () => page.locator("main > section").evaluate((node) => node.scrollTop);
    const top = await scroll();
    expect(top).toBeGreaterThan(0);
    await card.click();
    await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" }).first()).toBeInViewport();
    await page.getByRole("tab", { name: "Распознанный текст" }).click();
    await expect(page.locator(".transcript mark")).toContainText("214");
    await button(page, "Вернуться к ответу").click();
    await expect(card).toBeFocused();
    await expect(input).toHaveValue("Черновик следующего вопроса");
    await expect.poll(async () => Math.abs((await scroll()) - top)).toBeLessThanOrEqual(1);
  });
}

test("OCR · встроенная памятка и импорт того же файла без фрагментов печати", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Открыть пример").click();
  await button("Цитата 1").click();
  const ocr = page.getByRole("tab", { name: "Распознанный текст" });
  await ocr.click();
  const transcript = page.getByRole("region", { name: "Текст страницы" });
  const expected = await transcript.innerText();
  expect(expected).toContain("01. Личный кабинет");
  expect(expected).toContain("02. Выдача результатов.");
  expect(expected).toMatch(/личность[.]\s+Клиника «Северная» 2\/2$/);
  await expect(transcript.locator("mark")).toContainText("214");
  await button("Вернуться к ответу").click();
  await startDownload(page);
  await expect(button("Доступно офлайн")).toBeVisible();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button("Добавить PDF").click()]);
  await chooser.setFiles(resolve("eval/demo/results.pdf"));
  await expect(scopeButton(page)).toHaveText("results.pdf", {
    timeout: 45000,
  });
  await page.getByLabel("Вопрос по PDF").fill("Где получить результаты анализов?");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /results\.pdf Страница 2 из/ }).click();
  await ocr.click();
  await expect(transcript).toHaveText(expected);
  await expect(transcript.locator("mark")).toContainText("214");
  await page.getByRole("tab", { name: "Оригинал" }).click();
  await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" }).first()).toBeInViewport();
});
