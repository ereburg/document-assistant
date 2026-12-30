import { expect, test, type Locator } from "@playwright/test";
import { loginAsDemo } from "./login";

async function cursorOf(locator: Locator) {
  await expect(locator).toBeVisible();
  return locator.evaluate((element) => getComputedStyle(element).cursor);
}

async function expectCursor(locator: Locator, cursor: string) {
  expect(await cursorOf(locator)).toBe(cursor);
}

async function expectPointer(locator: Locator) {
  await expectCursor(locator, "pointer");
}

test("chat controls distinguish available, editable and disabled actions", async ({ page }) => {
  await loginAsDemo(page);
  await expectPointer(page.getByRole("link", { name: "Контекст · Чат", exact: true }));
  for (const name of [
    "Новый диалог",
    "Тёмная тема",
    "Выбрать документы",
    "Где получить результаты анализов?",
    "Поиск по истории диалогов",
  ])
    await expectPointer(page.getByRole("button", { name }));
  await expectCursor(page.getByRole("textbox", { name: "Вопрос" }), "text");
  await expectCursor(page.getByRole("button", { name: "Спросить" }), "not-allowed");
  await page.getByRole("combobox", { name: "Провайдер" }).click();
  await expect(page.getByRole("option", { name: /Умный|Быстрый|Большой контекст/ })).toHaveCount(0);
  await expect(page.getByText("Локальный поиск по документам")).toBeVisible();
  await expect(page.getByRole("option", { name: "Демо" })).toBeEnabled();
});
test("library and expenses controls are interactive", async ({ page }) => {
  await loginAsDemo(page);
  await page.goto("/documents");
  await expectPointer(page.getByRole("button", { name: "Загрузить файл" }));
  await expectCursor(page.getByRole("searchbox").first(), "text");
  await page.getByRole("link", { name: "Расходы" }).click();
  for (const name of ["Сегодня", "За всё время"]) await expectPointer(page.getByRole("tab", { name }));
});
test("enabled send button uses pointer after typing", async ({ page }) => {
  await loginAsDemo(page);
  await page.getByRole("textbox", { name: "Вопрос" }).fill("тест");
  await expectPointer(page.getByRole("button", { name: "Спросить" }));
});
