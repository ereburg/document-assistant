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
  await page.getByLabel("Область поиска").selectOption("tarify");
  await page.getByLabel("Вопрос по PDF").fill("Терапевт, первичный приём");
  await page.keyboard.press("Enter");
  await expect(page.locator(".answer")).toContainText("2 400");
  await click("Меню");
  await click("Где получить результаты анализов?");
  await expect(page.locator(".answer")).toContainText("214");
  await click("Меню");
  await click("Хранилище");
  await click("Удалить документы и диалоги");
  await click("Удалить");
  await expect(page.locator(".intro")).toBeVisible();
  await page.reload();
  await expect(page.locator("main")).not.toHaveAttribute("inert", "");
  await expect(page.locator(".intro")).toBeVisible();
});
