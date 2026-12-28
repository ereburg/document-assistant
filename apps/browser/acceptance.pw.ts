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

for (const width of [1360, 320]) {
  test("темы, доступность и клавиатура · " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.goto("/");
    await expect(button(page, ready)).toBeVisible();
    for (const theme of ["light", "dark"]) {
      await expect(page.locator(".web")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark)/);
      await audit(page, theme + " start");
      await button(page, "Сменить тему").click();
    }
    await button(page, "Открыть пример").focus();
    await page.keyboard.press("Enter");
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
        // The page is inert while IndexedDB opens. Offline preparation can continue in parallel.
        await expect(page.locator("main:not([inert])")).toBeVisible();
        await example.focus();
        await expect(example).toBeFocused();
        await page.keyboard.press("Enter");
      }
      const mark = (value: string) => page.locator(".ocr-layer mark").filter({ hasText: value });
      await expect(mark("214")).toBeInViewport();
      const first = Date.now() - start;
      await button(page, "Вернуться к ответу").click();
      await expect(button(page, ready)).toBeVisible();
      await context.setOffline(true);
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        button(page, "Добавить PDF").click(),
      ]);
      // This two-page scan is not one of the files shipped in the PWA.
      await chooser.setFiles(resolve("docs/sample.pdf"));
      await expect(page.getByRole("combobox").locator("option:checked")).toHaveText("sample.pdf", {
        timeout: 45000,
      });
      await page.getByLabel("Вопрос по PDF").fill("До скольки открыта запись?");
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: /sample\.pdf стр\. 2/ }).click();
      await expect(mark("20:00")).toBeInViewport();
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
  await expect(button(page, ready)).toBeVisible();
  const installed = Date.now();
  await page.getByLabel("PDF · до").setInputFiles({
    name: "local-only-7219.pdf",
    mimeType: "application/pdf",
    buffer: readFileSync(resolve("eval/demo/results.pdf")),
  });
  await expect(page.getByRole("combobox").locator("option:checked")).toHaveText("local-only-7219.pdf", {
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
