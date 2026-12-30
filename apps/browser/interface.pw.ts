import { scopeButton, selectFile } from "./scope-test";
import { startDownload } from "./download-test";
import { test, expect } from "@playwright/test";

for (const width of [1360, 390]) {
  test("Навигация, темы, цитаты и библиотека · " + width, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 844 });
    const btn = (name: string) => page.getByRole("button", { name, exact: true });
    const snap = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: ".cache/screens/" + width + name + ".png", animations: "disabled" });
    };
    await page.goto("/");
    await startDownload(page);
    await expect(btn("Доступно офлайн")).toBeVisible();
    await context.setOffline(true);
    const primary = btn("Открыть пример");
    await expect(primary).toHaveAttribute("data-kind", "primary");
    await expect(primary).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await snap("start");
    await btn("Сменить тему").click();
    await snap("dark");
    if (width < 900) await btn("Меню").click();
    await btn("Как это работает").click();
    for (const target of [".actions", "form", ".quote"]) {
      const tip = page.getByRole("dialog");
      await expect(tip).toBeVisible();
      const focus = page.locator(target);
      await expect(focus).toBeVisible();
      await expect
        .poll(async () => {
          const a = await tip.boundingBox(),
            b = await focus.boundingBox();
          return a && b && (a.y + a.height <= b.y || b.y + b.height <= a.y);
        })
        .toBeTruthy();
      await snap("guide" + target.replace(".", ""));
      await tip.locator(".primary").click();
    }
    const mark = page.locator(".ocr-layer mark").filter({ hasText: "214" });
    await expect(mark).toBeInViewport();
    await snap("source");
    await btn("Увеличить").click();
    await expect(page.getByText("110%", { exact: false }).first()).toBeVisible();
    await btn("Предыдущая страница").click();
    await expect(page.locator(".pdf-text:not(.ocr-layer)")).toBeVisible();
    await btn("Следующая страница").click();
    await expect(mark).toBeInViewport();
    await page.keyboard.press("Escape");
    await btn("Сменить тему").click();
    await snap("chat");
    await btn("Цитата 1").click();
    await expect(mark).toBeInViewport();
    await snap("lightSource");
    await btn("Вернуться к ответу").click();
    await expect(btn("Цитата 1")).toBeFocused();
    if (width < 900) await btn("Меню").click();
    await page.getByRole("button", { name: /^Документы/ }).click();
    if (width >= 900)
      await expect(page.getByRole("button", { name: /^Документы/ })).toHaveAttribute("aria-current", "page");
    await snap("docs");
    await page.getByLabel("Поиск документов").fill("Тариф");
    await expect(page.locator(".file")).toHaveCount(1);
    await page.locator(".file").click();
    await expect(page.locator(".markdown")).toContainText("Терапевт");
    await btn("К документам").click();
    await btn("Доступно офлайн").click();
    await expect(
      page
        .locator(".line")
        .filter({ hasText: "Ресурсы приложения" })
        .getByText(/\d+.*МБ/),
    ).toBeVisible();
    await snap("storage");
    await btn("Удалить документы и диалоги").click();
    await btn("Отмена").click();
    await page.reload();
    await expect(mark).toHaveCount(0);
    await expect(btn("Цитата 1")).toBeVisible();
  });
}

test("Узкий экран, уменьшенное движение, история и очистка", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await page.goto("/");
  await click("Открыть пример");
  await click("Цитата 1");
  await expect(page.locator("article")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".ocr-layer mark").first()).toBeInViewport();
  await click("Назад");
  await click("Меню");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Меню" })).toBeFocused();
  await click("Меню");
  await click("Новый диалог");
  await selectFile(page, "Тарифы клиники.md");
  await page.getByLabel("Вопрос по PDF").fill("Терапевт, первичный приём");
  await page.keyboard.press("Enter");
  await expect(page.locator(".answer")).toContainText("2 400");
  await click("Меню");
  await click("Где получить результаты анализов?");
  await expect(page.locator(".answer")).toContainText("214");
  await click("Меню");
  await click("Хранилище");
  await click("Удалить документы и диалоги");
  await expect(page.getByRole("button", { name: "Отмена" })).toBeFocused();
  await click("Удалить");
  await expect(page.locator("main")).toBeFocused();
  await expect(page.locator(".intro")).toBeVisible();
  await page.reload();
  await expect(page.locator("main")).not.toHaveAttribute("inert", "");
  await expect(page.locator(".intro")).toBeVisible();
});

test("Чат · клавиатура проходит по вложенным действиям в обоих направлениях", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/");
  await page.getByRole("button", { name: "Открыть пример", exact: true }).click();
  const form = page.locator("form");
  const text = form.getByLabel("Вопрос по PDF");
  await text.fill("Где получить результаты?");
  const attach = form.getByRole("button", { name: "Добавить PDF" });
  const picker = scopeButton(page);
  await expect(form.getByRole("combobox")).toHaveCount(0);
  const send = form.getByRole("button", { name: "Найти ответ" });
  for (const control of [attach, picker, send]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
    await expect(form).toHaveCSS("outline-style", "none");
  }
  for (const control of [picker, attach, text]) {
    await page.keyboard.press("Shift+Tab");
    await expect(control).toBeFocused();
  }
  await expect(form).toHaveCSS("outline-width", "2px");
  await expect(text).toHaveValue("Где получить результаты?");
});

test("Навигация сохраняет активный раздел, помощь и фокус при смене ширины", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 1150, height: 720 });
  await page.goto("/");
  await button("Свернуть").click();
  await button("Документы").click();
  await expect(button("Документы")).toHaveAttribute("aria-current", "page");
  await expect(button("Как это работает")).toBeVisible();
  await button("Хранилище").click();
  await expect(button("Хранилище")).toHaveAttribute("aria-current", "page");
  await expect(button("Документы")).not.toHaveAttribute("aria-current", "page");
  await button("Как это работает").click();
  await expect(page.getByRole("dialog")).toContainText("Шаг 1 из 3");
  await button("Пропустить").click();
  await page.setViewportSize({ width: 568, height: 320 });
  await button("Меню").press("Enter");
  const dialog = page.getByRole("dialog", { name: "Меню" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeFocused();
  await expect(dialog).toHaveCSS("outline-style", "none");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Как это работает" }).focus();
  await expect(dialog.getByRole("button", { name: "Как это работает" })).toBeInViewport();
  await page.setViewportSize({ width: 1220, height: 700 });
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page.getByRole("navigation", { name: "Основная навигация" })).toHaveCount(1);
});
