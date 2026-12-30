import { expect, test, type Page } from "@playwright/test";
import { startDownload } from "./download-test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function ready(page: Page) {
  await page.goto("/");
  await startDownload(page);
  await expect(button(page, "Доступно офлайн")).toBeVisible();
  await page.context().setOffline(true);
}
const paths = ["receipt", "rental", "october"].map((name) => "eval/demo/" + name + ".pdf");
const selection = (page: Page) => page.getByLabel("Область поиска").locator("option:checked");
const field = (page: Page) => page.getByLabel("Вопрос по PDF");
async function openLibrary(page: Page) {
  if (page.viewportSize()!.width <= 900) await button(page, "Меню").click();
  await page.getByRole("button", { name: /^Документы/ }).click();
}
test("Пакет офлайн · обрыв записи второго файла и повтор только его", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await ready(page);
  await page.evaluate(() => {
    let n = 0;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "files" && ++n === 2) {
        IDBObjectStore.prototype.put = put;
        throw new DOMException("quota", "QuotaExceededError");
      }
      return put.call(this, value, key);
    };
  });
  await page.getByLabel("PDF · до").setInputFiles(paths.slice(0, 2));
  await button(page, "Повторить загрузку rental.pdf · 2").click();
  await expect(selection(page)).toHaveText("Выбрано · 2");
  await expect(page.getByRole("region", { name: "Результаты загрузки" }).getByText("Сохранён")).toHaveCount(
    2,
  );
  await button(page, "Скрыть отчёт").click();
  await openLibrary(page);
  await expect(page.locator("button.file")).toHaveCount(2);
  await button(page, "rental.pdf").click();
  await button(page, "Спросить по файлу").click();
  await expect(selection(page)).toHaveText("rental.pdf");
});
for (const width of [320, 1280]) {
  test("Область поиска Web · выбор, история и удаление " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light", reducedMotion: "reduce" });
    await ready(page);
    await page.getByLabel("PDF · до").setInputFiles(paths);
    await expect(selection(page)).toHaveText("Выбрано · 3");
    await button(page, "Скрыть отчёт").click();
    const picker = button(page, "Выбрать документы");
    await picker.click();
    const dialog = page.getByRole("dialog", { name: "Выбор документов" });
    const check = (name: string) => dialog.getByRole("checkbox", { name });
    await check("october.pdf").uncheck();
    await check("rental.pdf").uncheck();
    await check("receipt.pdf").uncheck();
    await expect(button(page, "Применить")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(picker).toBeFocused();
    await expect(selection(page)).toHaveText("Выбрано · 3");
    await page.getByLabel("Область поиска").selectOption({ label: "Выбрать несколько…" });
    await check("october.pdf").uncheck();
    await button(page, "Применить · 2").click();
    await field(page).fill("Обзор документов");
    await field(page).press("Enter");
    await expect(page.locator(".answer")).toBeVisible();
    await page.reload();
    await expect(selection(page)).toHaveText("Выбрано · 2");
    await expect(page.locator(".message")).not.toContainText("october.pdf");
    const prompt = "Где получить результаты анализов?";
    await field(page).fill(prompt);
    await field(page).press("Enter");
    await expect(page.getByText("Совпадений не найдено.", { exact: true })).toBeVisible();
    await field(page).fill("Мой черновик");
    await openLibrary(page);
    const remove = async () => {
      await button(page, "Действия с файлом «receipt.pdf»").click();
      await page.getByRole("menuitem", { name: "Удалить" }).click();
    };
    await remove();
    await button(page, "Отмена").click();
    await remove();
    await button(page, "Удалить").click();
    await expect(button(page, "receipt.pdf")).toHaveCount(0);
    if (width === 320) await button(page, "Меню").click();
    await button(page, prompt).click();
    await expect(field(page)).toHaveValue("Мой черновик");
    await expect(button(page, "Найти ответ")).toBeDisabled();
    await button(page, "Уточнить выбор").click();
    await expect(check("rental.pdf")).toBeChecked();
    await button(page, "Применить · 1").click();
    await expect(selection(page)).toHaveText("rental.pdf");
    await expect(button(page, "Найти ответ")).toBeEnabled();
    await page.reload();
    await expect(button(page, "Уточнить выбор")).toBeVisible();
  });
}
