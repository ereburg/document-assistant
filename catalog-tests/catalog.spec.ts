import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { readFileSync } from "node:fs";

type Entry = { id: string; type: string; name: string; title: string; exportName: string };
const entries: Record<string, Entry> = JSON.parse(
  readFileSync(".cache/storybook/index.json", "utf8"),
).entries;
const stories = Object.values(entries).filter((entry) => entry.type === "story");

async function open(page: Page, story: Entry, theme = "light") {
  // Playwright owns the axe run here. The interactive catalog keeps automatic checks.
  const params = new URLSearchParams({
    id: story.id,
    viewMode: "story",
    globals: `theme:${theme};a11y.manual:!true`,
  });
  await page.goto("iframe.html?" + params);
  await expect(page.locator(".catalog")).toHaveAttribute("data-theme", theme);
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Measure final colours after entrance transitions. Spinners are intentionally infinite.
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    );
  });
}
function find(name: string) {
  const story = stories.find((entry) => entry.exportName === name);
  if (!story) throw Error("Missing story " + name);
  return story;
}
test.beforeEach(async ({ page, baseURL }) => {
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (!url.href.startsWith(baseURL!) || url.pathname.includes("/api/")) {
      expect.soft(false, "Unexpected catalog request: " + url.origin + url.pathname).toBe(true);
      return route.abort();
    }
    return route.continue();
  });
});

test("every section has examples", () => {
  expect(new Set(stories.map((s) => s.title.split("/")[0]))).toEqual(
    new Set(["Основы", "Компоненты", "Сценарии", "Состояния", "Доступность"]),
  );
});
for (const story of stories) {
  test(story.title + " · " + story.name, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const width of [320, 1280]) {
      for (const theme of ["light", "dark"]) {
        await page.setViewportSize({ width, height: 840 });
        await open(page, story, theme);
        await expect(page.locator("html")).toHaveAttribute("lang", "ru");
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          page.viewportSize()!.width,
        );
        const report = await new AxeBuilder({ page })
          .include(".catalog")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect
          .soft(
            report.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
            theme + " " + width,
          )
          .toEqual([]);
      }
    }
    expect(errors).toEqual([]);
  });
}
test("keyboard and focus return", async ({ page }) => {
  await open(page, find("Provider"), "dark");
  const trigger = page.getByRole("combobox");
  await trigger.press("Enter");
  await expect(page.getByRole("option", { name: /OpenRouter/ })).toBeDisabled();
  await expect(page.locator('[data-slot="select-content"]')).toHaveCSS("background-color", "rgb(37, 41, 38)");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await open(page, find("Keyboard"));
  await page.getByRole("textbox").fill("Клиника");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Клиника");
});
test("confirmation has no network side effects", async ({ page }) => {
  const calls: string[] = [];
  await page.route("**/api/**", (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  for (const name of ["Dialog", "Failure"]) {
    await open(page, find(name));
    const trigger = page.getByRole("button", { name: "Удалить документ" });
    await trigger.click();
    await expect(page.getByText("Отмена")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page.getByRole("button", { name: "Удалить", exact: true }).click();
    await expect(page.getByRole(name === "Dialog" ? "status" : "alert")).toBeVisible();
  }
  expect(calls).toEqual([]);
});
test("citation, retry and reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, find("Reduced"));
  await expect(page.locator(".working")).toHaveCSS("animation-name", "none");
  await open(page, find("Cited"));
  const quote = page.getByRole("button", { name: /Открыть цитату/ }).last();
  await expect(quote).toHaveAccessibleName(/Открыть цитату 1 из .*30 минут/);
  await quote.click();
  await expect(page.getByRole("region")).toContainText("Приходите за 10 минут");
  await page.getByText("Закрыть цитату").click();
  await expect(quote).toBeFocused();
  await open(page, find("Offline"));
  await page.getByText("Повторить").click();
  await expect(page.getByRole("status")).toHaveText("Список обновлён");
});

test("upload progress, toast and file menu", async ({ page }) => {
  await open(page, find("Upload"));
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "42");
  await open(page, find("Toasts"), "dark");
  await page.getByText("Успех").click();
  const toast = page.getByRole("dialog", { name: "Файл загружен" });
  await toast.hover();
  await toast.getByRole("button", { name: "Закрыть уведомление" }).click();
  await expect(toast).toBeHidden();
  await open(page, find("Actions"));
  await page.getByRole("button", { name: /Действия с файлом/ }).click();
  await page.getByRole("menuitem", { name: "Удалить" }).click();
  await expect(page.getByRole("status")).toHaveText("Выбрано удаление");
});

test("overview opens first and links to all sections", async ({ page }) => {
  expect(stories[0].exportName).toBe("Overview");
  await open(page, stories[0]);
  const links = await page
    .locator(".catalog-links a")
    .evaluateAll((nodes) => nodes.map((el) => el.getAttribute("href")?.split("/story/")[1]));
  expect(links).toHaveLength(6);
  for (const id of links) expect(entries[id!]?.type).toBe("story");
});

test("shared controls retain focus and loading cues without motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const theme of ["light", "dark"]) {
    await open(page, find("Busy"), theme);
    await expect(page.getByRole("button")).toBeDisabled();
    const spinner = page.getByRole("status", { name: "Загрузка" });
    await expect(spinner).toBeVisible();
    await expect(spinner).toHaveCSS("animation-name", "none");
    await open(page, find("Keyboard"), theme);
    const input = page.getByRole("textbox");
    await input.focus();
    await expect(input).toHaveCSS("outline-style", "solid");
    await input.fill("Тест");
    const ring = await input.evaluate((el) => getComputedStyle(el).outlineColor);
    await input.press("Tab");
    await expect(page.getByRole("button")).toHaveCSS("outline-style", "solid");
    await expect(page.getByRole("button")).toHaveCSS("outline-color", ring);
  }
});

test("reader navigation and zoom limits are consistent across surfaces", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 780 });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await open(page, find("SourceLoading"));
  await expect(button("Назад по документу")).toBeDisabled();
  await expect(button("Вперёд по документу")).toBeDisabled();
  for (const source of [true, false]) {
    await open(page, find(source ? "SourcePage" : "DocumentPage"), "dark");
    const back = button(source ? "Назад по документу" : "Предыдущая страница");
    const next = button(source ? "Вперёд по документу" : "Следующая страница");
    if (source) await back.press("Enter");
    await expect(back).toBeDisabled();
    await expect(page.locator("mark")).toHaveCount(0);
    await next.press("Enter");
    await expect(next).toBeDisabled();
    await expect(page.locator("mark")).toHaveText("кабинете 214");
    const minus = button("Уменьшить масштаб");
    await minus.press("Enter");
    await minus.press("Enter");
    await expect(minus).toBeDisabled();
    await page.getByRole("button", { name: "Сбросить масштаб, сейчас 80%" }).click();
    await expect(page.getByRole("button", { name: "Сбросить масштаб, сейчас 100%" })).toHaveText("100%");
    const plus = button("Увеличить масштаб");
    for (let i = 0; i < 20; i++) await plus.press("Enter");
    await expect(plus).toBeDisabled();
    await expect(page.getByRole("button", { name: "Сбросить масштаб, сейчас 300%" })).toHaveText("300%");
  }
  await open(page, find("FragmentPage"));
  const plus = button("Увеличить текст");
  for (let i = 0; i < 8; i++) await plus.press("Enter");
  await expect(plus).toBeDisabled();
});

test("static manager opens every overview link under a subpath and retains the theme", async ({ page }) => {
  test.setTimeout(45000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(new URL(response.url()).pathname);
  });
  const canvas = page.frameLocator("#storybook-preview-iframe");
  const overview = "./?path=/story/" + stories[0].id + "&globals=theme:dark";
  await page.goto(overview);
  const links = canvas.locator(".catalog-links a");
  await expect(links).toHaveCount(6);
  const controls = page.getByRole("tab", { name: /^Controls/ });
  await expect(controls).toBeHidden();
  for (let i = 0; i < 6; i++) {
    const link = links.nth(i);
    const id = (await link.getAttribute("href"))!.split("/story/")[1].split("&")[0];
    await link.click();
    await expect(canvas.locator(".catalog h1")).toHaveText(entries[id].name);
    await expect(canvas.locator(".catalog")).toHaveAttribute("data-theme", "dark");
    expect(new URL(page.url()).searchParams.get("path")).toBe("/story/" + id);
    if (entries[id].exportName === "Playground") await expect(controls).toBeVisible();
    if (entries[id].exportName === "FirstVisit") await expect(controls).toBeHidden();
    if (i < 5) await page.goBack();
  }
  await page.reload();
  await expect(canvas.locator(".catalog")).toHaveAttribute("data-theme", "dark");
  expect(errors).toEqual([]);
});

test("entry sources are standalone and keyboard accessible", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, theme] of [
    [320, "dark"],
    [1280, "light"],
  ] as const) {
    await page.setViewportSize({ width, height: 780 });
    await open(page, find("FirstVisit"), theme);
    const citation = page.locator(".entry-cite");
    await citation.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect
      .poll(() => dialog.locator("img").evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
    const report = await new AxeBuilder({ page })
      .include(".entry-dialog")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(report.violations.map((v) => v.id)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(citation).toBeFocused();
    await page.getByRole("button", { name: "Тарифы", exact: true }).click();
    await citation.click();
    await expect(dialog.locator("mark")).toContainText("3 100");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Нет данных" }).click();
    await expect(citation).toHaveCount(0);
  }
});

test("mobile tour and quota reset work with local sample data", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const button = (name: RegExp) => page.getByRole("button", { name });
  await open(page, find("QuotaMeter"));
  for (let n = 5; n >= 0; n--) {
    await expect(page.getByRole("button", { name: "Вопросы к ИИ: осталось " + n + "/5" })).toBeVisible();
    await button(n ? /Списать вопрос/ : /Сбросить/).click();
  }
  await expect(page.getByRole("button", { name: "Вопросы к ИИ: осталось 5/5" })).toBeVisible();
  await open(page, find("Onboarding"), "dark");
  await button(/Показать знакомство/).click();
  await button(/Показать за 3 шага/).click();
  for (let i = 1; i <= 3; i++) {
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(i + " ИЗ 3");
    await expect(page.locator(".tour-focus")).toBeInViewport();
    await button(i === 3 ? /Готово/ : /Далее/).click();
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("показ ответа · пропуск, отмена, ошибка и повтор", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await open(page, find("SlowAnswer"));
  await button("Отменить").click();
  await expect(page.getByRole("status")).toContainText("отменён");
  await button("Показать ещё раз").click();
  await button("Показать сразу").click();
  await expect(page.locator(".answer")).toContainText("214");
  await open(page, find("RetryAnswer"), "dark");
  await expect(page.getByRole("alert")).toBeVisible();
  await button("Повторить").click();
  await expect(page.locator(".demo-phase")).toBeVisible();
  await expect(page.locator(".quote")).toHaveCount(1, { timeout: 5500 });
  await open(page, find("MultipleAnswers"));
  await button("Показать сразу").click();
  await expect(page.locator(".quote")).toHaveCount(2);
  await open(page, find("EmptyAnswer"));
  await expect(page.locator(".answer")).toContainText("Совпадений не найдено");
});

test("карточки источников · раскрытие, оригинал и несколько файлов", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const name of ["ContextSource", "CombinedSource"]) {
    await open(page, find(name), "dark");
    const toggle = page.locator(".source-toggle");
    await toggle.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".neighbor").last()).toBeVisible();
    await expect(page.locator(".neighbor").last()).toContainText("бумажной копии");
    await toggle.press("Space");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await page.locator(".quote").press("Enter");
    await expect(page.getByRole("dialog")).toContainText("Страница 2");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await open(page, find("PreviewSource"));
  await expect(page.locator(".source-thumb canvas")).toBeVisible();
  await expect(page.locator(".source-toggle")).toHaveCount(0);
  await open(page, find("MultipleLinks"));
  await page.locator(".quote").nth(1).click();
  await expect(page.getByRole("dialog")).toContainText("Договор аренды.pdf");
});

test("выбор между источниками и возврат к вариантам", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await open(page, find("ChooseReceipt"), "dark");
  await page.locator(".pick").filter({ hasText: "4 120" }).press("Enter");
  await expect(page.locator(".answer")).toContainText("4 120");
  await expect(page.locator(".source-combined")).toBeFocused();
  await page.getByRole("button", { name: /Все варианты/ }).click();
  await expect(page.locator(".pick")).toHaveCount(2);
  await open(page, find("MissingFact"));
  await page.getByRole("button", { name: "Изменить вопрос" }).click();
  await expect(page.getByRole("textbox")).toHaveValue("Какой телефон у коворкинга?");
});

test("раздельные списки, текст страницы и совместный просмотр", async ({ page }) => {
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await open(page, find("PersonalFiles"));
  await expect(page.locator(".file")).toContainText("Мой договор");
  await click("Примеры");
  await expect(page.locator(".file")).toContainText("Памятка");
  await click("Сбросить примеры");
  await click("Отмена");
  await expect(page.locator(".file")).toContainText("Памятка");
  await click("Сбросить примеры");
  await click("Сбросить");
  await expect(page.locator(".file")).toContainText("Мой договор");
  await click("Примеры");
  await expect(page.locator(".file")).toHaveCount(0);
  await click("Свои PDF");
  await expect(page.locator(".file")).toHaveCount(1);
  await open(page, find("ScanComparison"), "dark");
  await expect(page.locator(".transcript mark")).toContainText("214");
  await expect(page.locator(".sheet img")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 760 });
  await expect(page.locator(".sheet")).toBeHidden();
  await click("Предыдущая страница");
  await expect(page.locator(".transcript")).toContainText("Справочник");
  await click("Оригинал");
  await expect(page.locator(".transcript")).toHaveCount(0);
});
