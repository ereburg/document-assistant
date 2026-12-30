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
for (const theme of ["light", "dark"]) {
  test("Действия в сообщении об ошибке · " + theme, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page, find("RetryNotice"), theme);
    const alert = page.getByRole("alert");
    await expect(alert).toHaveAttribute("data-tone", "error");
    await expect(alert.locator('[data-slot="alert-title"]')).toHaveCSS(
      "color",
      await alert.locator(".kui-notice-icon").evaluate((icon) => getComputedStyle(icon).color),
    );
    await expect(alert.getByRole("button")).toHaveCount(2);
    for (const action of await alert.getByRole("button").all()) {
      await expect(action).toBeInViewport({ ratio: 1 });
      expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await alert.getByRole("button", { name: "Позже" }).click();
    await expect(alert).toHaveCount(0);
  });
}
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
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toContainText("Авто");
  await expect(page.locator('[data-slot="select-content"]')).toBeHidden();
  await trigger.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("option", { name: "Авто" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("option", { name: "Демо" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("option", { name: /OpenRouter/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(trigger).toContainText("Авто");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("option", { name: "Локальная модель" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger).toContainText("Локальная модель");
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
  const quote = page.getByRole("button", { name: /Сверить с оригиналом/ }).last();
  await expect(quote).toHaveAccessibleName(
    /1 Памятка пациента\.pdf Страница 2 .*30 минут.*Сверить с оригиналом/,
  );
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
  await expect(page.getByText("42%")).toBeVisible();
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
  await expect(button("Предыдущая страница")).toBeDisabled();
  await expect(button("Следующая страница")).toBeDisabled();
  for (const source of [true, false]) {
    await open(page, find(source ? "SourcePage" : "DocumentPage"), "dark");
    const back = button("Предыдущая страница");
    const next = button("Следующая страница");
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
  await button(/Как это работает/).click();
  for (let i = 1; i <= 3; i++) {
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Шаг " + i + " из 3");
    await expect(page.locator(".tour-focus")).toBeInViewport();
    await button(i === 3 ? /Готово/ : /Далее/).click();
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const source = button(/Сверить с оригиналом/);
  await source.press("Enter");
  await expect(page.getByRole("region")).toContainText("214");
  await button(/Закрыть цитату/).click();
  await expect(source).toBeFocused();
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
  await page.getByRole("tab", { name: "Примеры", exact: true }).click();
  await expect(page.locator(".file")).toContainText("Памятка");
  await click("Сбросить примеры");
  await click("Отмена");
  await expect(page.locator(".file")).toContainText("Памятка");
  await click("Сбросить примеры");
  await click("Сбросить");
  await expect(page.locator(".file")).toContainText("Мой договор");
  await page.getByRole("tab", { name: "Примеры", exact: true }).click();
  await expect(page.locator(".file")).toHaveCount(0);
  await page.getByRole("tab", { name: "Свои PDF", exact: true }).click();
  await expect(page.locator(".file")).toHaveCount(1);
  await open(page, find("ScanComparison"), "dark");
  await expect(page.locator(".transcript mark")).toContainText("214");
  await expect(page.locator(".sheet img")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 760 });
  await expect(page.locator(".sheet")).toBeHidden();
  await click("Предыдущая страница");
  await expect(page.locator(".transcript")).toContainText("Справочник");
  await page.getByRole("tab", { name: "Оригинал", exact: true }).click();
  await expect(page.locator(".transcript")).toHaveCount(0);
});

test("SourceLink · паритет Web и Server и выбор дополнительного фрагмента", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.setViewportSize({ width: 320, height: 780 });
    await open(page, find("SourceParity"), theme);
    const web = page.locator(".quote.kui-source");
    const server = page.locator(".quote-card.kui-source");
    for (const link of [web, server]) {
      await expect(link).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(link).toHaveCSS("border-top-width", "1px");
      await expect(link).toHaveAccessibleName(/Памятка пациента.*Страница 2.*Сверить с оригиналом/);
      await link.press("Enter");
      if (link === web) {
        await expect(page.getByRole("dialog")).toContainText("Страница 2");
        await page.keyboard.press("Escape");
      } else {
        await expect(link).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByRole("region")).toContainText("214");
        await page.getByText("Закрыть цитату").click();
      }
      await expect(link).toBeFocused();
    }
    await open(page, find("SeveralCitations"), theme);
    await expect(page.getByRole("button", { name: /Источник \[2\]/ })).toHaveText("[2]");
    const links = page.locator(".quote-card.kui-source");
    await expect(links).toHaveCount(2);
    await links.nth(1).press("Space");
    await expect(page.getByRole("region")).toContainText("20 минут");
    await expect(links.first()).toHaveAttribute("aria-pressed", "false");
    await expect(links.nth(1)).toHaveAttribute("aria-pressed", "true");
    await page.getByText("Закрыть цитату").click();
    await page.locator("summary").click();
    const extra = page.locator(".source-extra.kui-source");
    await expect(extra).toContainText("Перенос записи");
    await extra.press("Enter");
    await expect(page.getByRole("region")).toContainText("за сутки");
    await page.getByText("Закрыть цитату").click();
    await expect(extra).toBeFocused();
  }
});

test("Kotsarstvo UI · keyboard, touch and feedback in both products", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ reducedMotion: theme === "dark" ? "reduce" : "no-preference" });
    await page.setViewportSize({ width: theme === "dark" ? 320 : 1280, height: 830 });
    await open(page, find("ButtonParity"), theme);
    for (const name of ["Web", "Server"]) {
      const region = page.getByRole("region", { name });
      const next = region.getByRole("button", { name: "Следующая страница" });
      const bookmark = region.getByRole("button", { name: "Закладка" });
      await expect(region.locator('[aria-busy="true"]')).toBeDisabled();
      await expect(region.getByRole("button", { name: "Предыдущая страница" })).toBeDisabled();
      await next.press("Enter");
      await expect(region.getByText("Стр. 2 из 3")).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(bookmark).toBeFocused();
      await expect(bookmark).toHaveCSS("outline-style", "solid");
      await bookmark.hover();
      const bounds = await bookmark.boundingBox();
      if (theme === "dark") {
        expect(bounds!.width).toBeGreaterThanOrEqual(44);
        expect(bounds!.height).toBeGreaterThanOrEqual(44);
        await expect(bookmark).toHaveCSS("transition-duration", "0s");
      }
      await page.mouse.down();
      await expect(bookmark).not.toHaveCSS("filter", "none");
      expect(await bookmark.boundingBox()).toEqual(bounds);
      await page.mouse.up();
      await expect(bookmark).toHaveAttribute("aria-pressed", "true");
      await region.getByRole("button", { name: "Показать текст" }).click();
      await expect(region.locator("blockquote")).toContainText("214");
      await region.getByRole("button", { name: "Сбросить" }).click();
      await expect(bookmark).toHaveAttribute("aria-pressed", "false");
      await expect(region.locator("blockquote")).toHaveCount(0);
    }
  }
});

test("Kotsarstvo UI · file label, link and submit semantics", async ({ page }) => {
  await open(page, find("ButtonForm"));
  const file = page.locator('input[type="file"]');
  const label = page.locator("label.kui-button");
  await page.getByRole("link", { name: "К вопросу" }).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(file).toBeFocused();
  await expect(label).toHaveCSS("outline-style", "solid");
  const chooser = page.waitForEvent("filechooser");
  await label.click();
  await (
    await chooser
  ).setFiles({ name: "test.pdf", mimeType: "application/pdf", buffer: Buffer.from("pdf") });
  const result = page.locator("output");
  await expect(result).toHaveText("test.pdf");
  const blocked = page.getByRole("link", { name: "Архив" });
  await expect(blocked).toBeDisabled();
  await expect(blocked).not.toHaveAttribute("href");
  await blocked.press("Enter");
  await expect(page).not.toHaveURL(/#archive$/);
  await page.getByRole("link", { name: "К вопросу" }).click();
  const question = page.getByRole("textbox", { name: "Вопрос" });
  await expect(question).toBeFocused();
  await question.fill("Первый");
  const clear = page.getByRole("button", { name: "Очистить" });
  await expect(clear).toHaveAttribute("data-size", "icon-sm");
  await expect(clear).toHaveAttribute("data-slot", "button");
  await clear.click();
  await expect(result).toHaveText("test.pdf");
  await expect(question).toBeFocused();
  await question.fill("Второй");
  await question.press("Enter");
  await expect(result).toHaveText("Отправлено · Второй");
  await question.fill("Третий");
  await page.getByRole("button", { name: "Отправить" }).click();
  await expect(result).toHaveText("Отправлено · Третий");
});

test("Оболочка Web и Server · подтверждение без случайного удаления", async ({ page }) => {
  for (const width of [320, 1060]) {
    const mobile = width === 320;
    await page.emulateMedia({ reducedMotion: mobile ? "reduce" : "no-preference" });
    await page.setViewportSize({ width, height: mobile ? 568 : 680 });
    await open(page, find("DialogParity"), mobile ? "dark" : "light");
    for (const name of ["Web", "Server"]) {
      const region = page.getByRole("region", { name });
      const trigger = region.getByRole("button", { name: "Удалить документ" });
      await trigger.press("Enter");
      const dlg = page.getByRole("dialog", { name: "Удалить документ?" });
      await expect(dlg).toHaveAccessibleDescription(/Памятка пациента.pdf/);
      await expect(dlg).toContainText(
        name === "Web" ? "связанные ответы будут удалены" : "Ответы в чатах сохранятся",
      );
      const cancel = dlg.getByRole("button", { name: "Отмена" });
      await expect(cancel).toBeFocused();
      await expect(dlg).toHaveCSS("animation-name", mobile ? "none" : "kui-dialog-in");
      await expect
        .poll(() =>
          dlg.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return innerWidth <= 900
              ? Math.abs(r.bottom - innerHeight) < 1 && r.width === innerWidth
              : Math.abs(r.y + r.height / 2 - innerHeight / 2) < 1;
          }),
        )
        .toBe(true);
      const issues = await new AxeBuilder({ page })
        .include("dialog[open]")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(issues.violations.map((v) => [v.id, v.nodes.map((n) => n.failureSummary)])).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.mouse.click(4, 4);
      await expect(dlg).toHaveCount(0);
      await expect(region.locator("output")).toHaveCount(0);
      await trigger.click();
      await dlg.getByRole("button", { name: "Удалить", exact: true }).click();
      await expect(region.locator("output")).toHaveText("Действие подтверждено");
    }
  }
});
test("Dialog и Sheet · смена ширины и повторное открытие", async ({ page }) => {
  await page.setViewportSize({ width: 1060, height: 680 });
  await open(page, find("DialogLayouts"));
  const button = page.getByRole("button", { name: "Открыть диалог" });
  const dialog = page.getByRole("dialog");
  await button.press("Enter");
  await expect(dialog).toHaveAttribute("data-placement", "adaptive");
  await page.setViewportSize({ width: 901, height: 680 });
  await expect.poll(() => dialog.evaluate((el) => el.getBoundingClientRect().width)).toBe(440);
  await page.setViewportSize({ width: 900, height: 680 });
  await expect.poll(() => dialog.evaluate((el) => el.getBoundingClientRect().width)).toBe(900);
  await page.setViewportSize({ width: 390, height: 700 });
  await expect.poll(() => dialog.evaluate((el) => el.getBoundingClientRect().bottom)).toBe(700);
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await page.setViewportSize({ width: 1060, height: 680 });
  await page.getByRole("button", { name: "Открыть нижнюю панель" }).click();
  await expect(dialog).toHaveAttribute("data-placement", "sheet");
  await expect.poll(() => dialog.evaluate((el) => el.getBoundingClientRect().bottom)).toBe(680);
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(dialog).toHaveCount(0);
});

test("Общие поля · клавиатура, независимые значения и уменьшение движения", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const theme of ["dark", "light"]) {
    await open(page, find("FieldParity"), theme);
    for (const product of ["Web", "Server"]) {
      const area = page.getByRole("region", { name: product });
      const title = area.getByLabel("Название диалога");
      await expect(title).toHaveCSS("font-size", "16px");
      await title.fill("История " + product);
      await title.press("Tab");
      const question = area.getByLabel("Вопрос");
      await expect(question).toBeFocused();
      await question.fill("Где кабинет?");
      await area.getByRole("combobox").selectOption("PDF");
      const checkbox = area.getByRole("checkbox");
      await expect(checkbox).toBeChecked();
      await checkbox.press("Space");
      await expect(checkbox).not.toBeChecked();
      const toggle = area.getByRole("switch");
      await expect(toggle).not.toBeChecked();
      await toggle.press("Space");
      await expect(toggle).toBeChecked();
      expect(await toggle.evaluate((el) => getComputedStyle(el, "::before").transitionDuration)).toBe("0s");
      await expect(title).toHaveValue("История " + product);
    }
    await open(page, find("Fields"), theme);
    const search = page.getByRole("searchbox");
    await search.focus();
    await expect(search).toHaveCSS("outline-style", "none");
    await expect(page.locator(".kui-group")).toHaveCSS("outline-width", "2px");
    await search.press("Tab");
    await expect(page.locator(".kui-group")).toHaveCSS("outline-style", "none");
  }
});
test("Общие поля · проверка, ошибка, ожидание и сохранение", async ({ page }) => {
  await open(page, find("FieldValidation"), "dark");
  const submit = page.getByRole("button", { name: "Сохранить" });
  await submit.click();
  const name = page.getByLabel("Название диалога");
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription("Введите название диалога.");
  await name.fill("Расписание");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await name.press("Enter");
  await expect(name).toBeDisabled();
  await expect(page.getByRole("button")).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("status")).toHaveText("Название сохранено в примере");
  await expect(name).toBeEnabled();
});

test("Уведомления · повтор и независимость Web и Server", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await open(page, find("FeedbackParity"), "dark");
  const web = page.getByRole("region", { name: "Web" }),
    server = page.getByRole("region", { name: "Server" });
  await web.getByRole("button", { name: "Повторить" }).click();
  await expect(web.getByRole("button")).toHaveAttribute("aria-busy", "true");
  await expect(web.getByText("Документ открыт")).toBeVisible();
  await expect(server.getByRole("alert")).toBeVisible();
  await open(page, find("Help"));
  const info = page.getByRole("button", { name: "Сведения о хранении" });
  await info.focus();
  await expect(page.getByRole("tooltip")).toBeInViewport({ ratio: 0.98 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await info.press("Enter");
  await expect(page.getByText("Локальное хранение")).toBeVisible();
  await info.press("Enter");
  await expect(page.getByText("Локальное хранение")).toHaveCount(0);
  const trigger = page.getByRole("button", { name: "О хранении файлов" });
  await trigger.press("Enter");
  await expect(page.getByRole("dialog")).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});
test("Меню PDF · край экрана, навигация и возврат", async ({ page }) => {
  for (const [story, theme] of [
    ["PersonalFiles", "light"],
    ["Actions", "dark"],
  ]) {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page, find(story), theme);
    const trigger = page.getByRole("button", { name: /Действия с файлом/ });
    await trigger.press("ArrowUp");
    const menu = page.getByRole("menu");
    await expect(menu).toBeInViewport({ ratio: 0.99 });
    await expect(menu.getByRole("menuitem", { name: "Удалить" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Открыть документ" })).toBeFocused();
    await page.setViewportSize({ width: 960, height: 540 });
    await expect(menu).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});

test("Вкладки библиотеки · поиск, возврат фокуса и стрелки", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await open(page, find("PersonalFiles"), "dark");
  const input = page.getByLabel("Поиск документов");
  await input.fill("Квитанция");
  await expect(page.getByText("Документов не найдено")).toBeVisible();
  await page.getByRole("button", { name: "Очистить поиск" }).click();
  await expect(input).toBeFocused();
  await expect(page.locator(".file")).toContainText("Мой договор");
  await input.fill("Договор");
  const first = page.getByRole("tab", { name: "Свои PDF" }),
    second = page.getByRole("tab", { name: "Примеры" });
  await first.press("ArrowRight");
  await expect(second).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Примеры" })).toContainText("Памятка");
  await expect(input).toHaveValue("");
  await second.press("Home");
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute("aria-selected", "true");
});
test("Вкладки Web и Server · независимость, прогресс и уменьшенное движение", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, find("StateParity"));
  const web = page.getByRole("region", { name: "Web" }),
    server = page.getByRole("region", { name: "Server" });
  const bar = web.getByRole("progressbar");
  await expect(bar).not.toHaveAttribute("aria-valuenow");
  await expect(bar.locator("div")).toHaveCSS("animation-name", "none");
  await web.getByRole("button", { name: "Запустить" }).click();
  await expect(bar).toHaveAttribute("aria-valuenow", "0");
  for (const value of [25, 50, 75, 100]) {
    await web.getByRole("button", { name: "Дальше" }).click();
    await expect(bar).toHaveAttribute("aria-valuenow", String(value));
  }
  await expect(server.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
  await expect(server.locator(".kui-skeleton").first()).toHaveCSS("animation-name", "none");
  await expect(web.locator(".kui-skeleton")).toHaveCount(0);
  await server.getByRole("tab", { name: "Текущие" }).press("End");
  await expect(server.getByRole("tabpanel")).toContainText("Архив пуст");
  await expect(web.getByRole("tabpanel")).toContainText("Готов");
});

test("Карточки Web и Server · длинное имя, ссылка, права и фокус", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await open(page, find("FileParity"), "dark");
  const web = page.getByRole("region", { name: "Web" });
  const server = page.getByRole("region", { name: "Server" });
  const name = web.getByRole("button", { name: /^Регламент_/ });
  await name.focus();
  await expect(name).toBeFocused();
  await expect(name).toHaveText(await server.getByRole("link").first().innerText());
  await page.keyboard.press("Enter");
  await expect(page.getByText("Открыт локальный документ")).toBeVisible();
  await expect(server.getByRole("link").first()).toHaveAttribute("href", "/documents/contract");
  await expect(server.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "60");
  const trigger = server.getByRole("button", { name: /Действия с файлом «Памятка/ });
  await trigger.press("Enter");
  await expect(page.getByRole("menuitem")).toHaveCount(1);
  await expect(page.getByRole("menuitem")).toHaveText("Открыть документ");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("Навигация · независимые режимы, меню и тур", async ({ page }) => {
  await open(page, find("WorkspaceParity"), "dark");
  const web = page.getByRole("complementary", { name: "Web" });
  const server = page.getByRole("complementary", { name: "Server" });
  await web.getByRole("button", { name: "Свернуть" }).click();
  await expect(server.getByRole("button", { name: "Свернуть" })).toBeVisible();
  await web.getByRole("button", { name: "Настройки" }).press("Enter");
  await expect(web.getByRole("button", { name: "Настройки" })).toHaveAttribute("aria-current", "page");
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, find("MobileNavigation"));
  const menu = page.getByRole("button", { name: "Меню" });
  await menu.press("Enter");
  await page.getByRole("button", { name: "Расходы" }).click();
  await expect(page.getByText("Server · Расходы")).toBeVisible();
  await expect(menu).toBeFocused();
  await open(page, find("WebGuide"), "dark");
  await page.getByRole("button", { name: "Как это работает" }).click();
  const dialog = page.getByRole("dialog");
  for (let n = 1; n <= 3; n++) {
    await expect(dialog).toContainText("Шаг " + n + " из 3");
    await dialog.getByRole("button", { name: n === 3 ? "Открыть цитату" : "Далее" }).click();
  }
  await expect(dialog).toHaveCount(0);
});

test("выход, повтор и переход между библиотеками без запросов к серверу", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, find("ExitRetry"), "dark");
  const prompt = page.getByRole("dialog", { name: "Выйти из демо?" });
  await prompt.getByRole("button", { name: "Выйти из демо" }).click();
  await expect(prompt.getByRole("alert")).toContainText("Не удалось подтвердить выход");
  await prompt.getByRole("button", { name: "Повторить" }).click();
  await expect(page.getByText("Сессия завершена", { exact: true })).toBeVisible();
  await open(page, find("GuestSession"));
  await expect(page.getByRole("button", { name: "Войти в аккаунт" })).toHaveCount(0);
  await open(page, find("PersonalFromExample"), "dark");
  await page.getByRole("button", { name: "К своим PDF" }).click();
  await expect(page.getByRole("heading", { name: "Мои документы" })).toBeVisible();
});

for (const theme of ["light", "dark"]) {
  test("Цвет кнопки соответствует последствиям выхода · " + theme, async ({ page }) => {
    await page.setViewportSize(theme === "dark" ? { width: 320, height: 568 } : { width: 1280, height: 800 });
    await open(page, find("DemoSession"), theme);
    const action = (name: string) => page.getByRole("button", { name, exact: true });
    const exit = action("Выйти из демо");
    const danger = await exit.evaluate((el) => getComputedStyle(el).getPropertyValue("--kui-danger").trim());
    const red = await exit.evaluate((el, color) => {
      const probe = document.createElement("span");
      probe.style.color = color;
      el.appendChild(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    }, danger);
    await expect(exit).toHaveCSS("color", red);
    await exit.hover();
    await expect(exit).toHaveCSS("color", red);
    const login = action("Войти в аккаунт");
    await expect(login).toHaveAttribute("data-kind", "primary");
    await login.click();
    await expect(action("Завершить демо")).toHaveCSS("background-color", red);
    await expect(action("Отмена")).toBeFocused();
    await action("Отмена").click();
    await exit.click();
    const confirm = page.getByRole("dialog", { name: "Выйти из демо?" });
    await expect(confirm.getByRole("button", { name: "Выйти из демо" })).toHaveCSS("background-color", red);
    await expect(action("Отмена")).toHaveAttribute("data-kind", "outline");
  });
}

test("Server · вкладки разделяют примеры и собственные документы", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page, find("ServerCollections"), theme);
    const mine = page.getByRole("tab", { name: "Мои документы" });
    await mine.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Примеры" })).toBeFocused();
    await expect(page.getByRole("tabpanel")).toContainText("Памятка пациента.pdf");
    await expect(page.getByText("Моя памятка.pdf")).toHaveCount(0);
    await page.keyboard.press("Home");
    await expect(mine).toBeFocused();
    await expect(page.getByRole("tabpanel")).toContainText("Моя памятка.pdf");
  }
});

test("Первый запуск Server · независимый выбор примера и тура", async ({ page }) => {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await open(page, find("EntryChoiceStory"), width === 320 ? "dark" : "light");
    const start = page.getByRole("group", { name: "Начало работы" });
    await start.getByRole("button", { name: "Открыть пример" }).press("Enter");
    await expect(page.getByText(/кабинете 214/)).toBeVisible();
    await start.getByRole("button", { name: "Как это работает" }).click();
    await expect(page.getByText(/Шаг 1 из 3/)).toBeVisible();
  }
});

test("Server · сверка OCR на телефоне и компьютере", async ({ page }) => {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await open(page, find("ServerOcr"), width === 320 ? "dark" : "light");
    await page.getByRole("tab", { name: "Оригинал" }).press("ArrowRight");
    await expect(page.locator(".transcript mark")).toContainText("214");
    const side = page.getByRole("tab", { name: "Рядом" });
    if (width === 320) await expect(side).toHaveCount(0);
    else {
      await side.click();
      await expect(page.getByRole("img", { name: "Памятка пациента" })).toBeVisible();
      await expect(page.locator(".transcript mark")).toBeInViewport();
    }
  }
});

test("История · две записи, ошибка и повтор переименования", async ({ page }) => {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await open(page, find("HistoryRetry"), width === 320 ? "dark" : "light");
    const actions = page.getByRole("button", { name: /^Действия с диалогом/ });
    await expect(actions).toHaveCount(2);
    await actions.last().press("Enter");
    await page.getByRole("menuitem", { name: "Переименовать диалог" }).press("Enter");
    const input = page.getByLabel("Название диалога");
    await expect(input).toBeFocused();
    await input.fill("Мои результаты");
    await input.press("Enter");
    await expect(input).toHaveValue("Мои результаты");
    await page.getByRole("button", { name: "Повторить" }).click();
    await expect(actions.last()).toHaveAccessibleName("Действия с диалогом «Мои результаты»");
    await page.getByRole("searchbox").fill("МОИ");
    await expect(actions).toHaveCount(1);
    await actions.click();
    await page.getByRole("menuitem", { name: "Удалить диалог" }).click();
    await expect(page.getByRole("button", { name: "Отмена" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(actions).toBeFocused();
  }
});

test("Выбор файлов · подпись справа от флажка, фокус на заголовке", async ({ page }) => {
  for (const [width, theme] of [
    [320, "dark"],
    [420, "light"],
  ] as const) {
    await page.setViewportSize({ width, height: 746 });
    for (const name of ["SingleScope", "MultipleFiles", "PersonalScope"]) {
      await open(page, find(name), theme);
      if (name === "SingleScope") await page.locator("[data-document-scope]").click();
      const sheet = page.getByRole("dialog");
      await expect(sheet.getByRole("heading")).toBeFocused();
      await expect(sheet.getByRole("heading")).toHaveCSS("outline-style", "none");
      const rows = sheet.locator(".kui-choice-list > label");
      await expect(rows).toHaveCount(name === "PersonalScope" ? 2 : 3);
      await expect
        .poll(() =>
          rows.evaluateAll((items) =>
            items.every((row) => {
              const box = row.querySelector("input")!.getBoundingClientRect();
              const text = row.querySelector("span")!.getBoundingClientRect();
              return text.left > box.right && Math.abs(text.y + text.height / 2 - box.y - box.height / 2) < 2;
            }),
          ),
        )
        .toBe(true);
      await page.keyboard.press("Tab");
      await expect(sheet.getByRole("button", { name: "Закрыть" })).toBeFocused();
      await expect(sheet.getByRole("button", { name: "Закрыть" })).toHaveCSS("outline-style", "solid");
    }
  }
});

test("Область поиска · одна кнопка для одного и нескольких файлов", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page, find("SingleScope"), theme);
    const trigger = page.getByRole("button", { name: / · Выбрать документы$/ });
    await expect(trigger).toHaveCount(1);
    await expect(trigger).toHaveText("Выписка.pdf · 1 стр. · №1");
    await trigger.press("Enter");
    const items = page.getByRole("checkbox");
    await expect(items.first()).toBeChecked();
    await items.nth(1).check();
    await page.getByRole("button", { name: "Применить · 2" }).click();
    await expect(trigger).toHaveText("Выбрано · 2");
    await expect(trigger).toBeFocused();
    await trigger.press("Space");
    await page.getByRole("dialog").getByRole("button", { name: "Все документы" }).click();
    await expect(trigger).toHaveText("Все документы");
  }
});

test("Область поиска · отмена не сбрасывает предыдущий выбор", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, find("MultipleFiles"), "dark");
  const inputs = page.getByRole("checkbox");
  await inputs.nth(1).press("Space");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Выбрано · 2" }).click();
  await expect(inputs.nth(1)).not.toBeChecked();
  await inputs.nth(0).uncheck();
  await inputs.nth(2).uncheck();
  await expect(page.getByRole("button", { name: "Применить" })).toBeDisabled();
  await page.getByRole("button", { name: "Все документы" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("Обработка скана · отмена не получает фокус сама", async ({ page }) => {
  await open(page, find("ScanProgress"), "dark");
  const heading = page.getByRole("heading", { name: "Распознаём скан" });
  await expect(heading).toBeFocused();
  await expect(heading).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Tab");
  const stop = page.getByRole("button", { name: "Отменить обработку" });
  await expect(stop).toBeFocused();
  await expect(stop).toHaveCSS("outline-style", "solid");
});

test("Офлайн-пакет · закрытие, повтор и ошибка", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 746 });
  await open(page, find("DownloadPrompt"));
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "light dark");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light dark");
  await expect(page.locator("body")).toHaveCSS("color-scheme", "light");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Позже" }).click();
  await expect(page.getByText(/Файлы не скачиваются/)).toBeVisible();
  await page.getByRole("button", { name: "Показать запрос" }).click();
  await expect(dialog).toContainText("Работать без интернета?");
  for (const [theme, danger] of [
    ["light", "rgb(173, 48, 43)"],
    ["dark", "rgb(255, 151, 146)"],
  ] as const) {
    await open(page, find("DownloadError"), theme);
    await expect(dialog.getByRole("alert")).toHaveCSS("color", danger);
    await dialog.getByRole("button", { name: "Повторить загрузку" }).click();
    await expect(dialog.getByRole("progressbar")).toBeVisible();
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Свернуть уведомление" }).click();
    await page.getByRole("button", { name: "Показать ошибку" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
  }
});
