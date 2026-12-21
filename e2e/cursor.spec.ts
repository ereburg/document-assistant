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

test.describe("interactive cursors", () => {
  test("chat controls use pointer, text, and not-allowed cursors", async ({ page }) => {
    await loginAsDemo(page);
    await page.goto("/chat");
    await expect(page.getByRole("heading", { name: "Спросите по вашим документам" })).toBeVisible();

    await expectPointer(page.getByRole("link", { name: "Ассистент по документам" }));
    await expectPointer(page.getByRole("button", { name: "Новый чат" }).first());
    await expectPointer(page.getByRole("button", { name: "Тёмная тема" }));
    await expectPointer(page.getByRole("button", { name: "Модель" }));
    await expectPointer(page.getByRole("button", { name: "Настройки моделей" }));
    await expectPointer(page.getByRole("button", { name: "До которого часа открыта запись?" }));
    await expectPointer(page.locator("[aria-label='Прикрепить файл']"));
    await expectPointer(page.getByRole("button", { name: "Все документы" }));
    await expectPointer(page.locator("[data-sidebar='menu-button']").filter({ hasText: "Загрузить файл" }));

    await expectCursor(page.getByRole("textbox", { name: "Вопрос" }), "text");
    await expectCursor(page.getByRole("button", { name: "Отправить" }), "not-allowed");
    await expect(page.getByRole("button", { name: "Отправить" })).toBeDisabled();

    const railCursor = await cursorOf(page.locator("[data-slot='sidebar-rail']"));
    expect(["w-resize", "e-resize"]).toContain(railCursor);

    await page.getByRole("button", { name: "Модель" }).click();
    await expectPointer(page.getByRole("menuitemradio", { name: /Авто/ }));
    await expectPointer(page.getByRole("menuitemradio", { name: /Демо/ }));
    await expectCursor(page.getByRole("menuitemradio", { name: /YandexGPT/ }), "not-allowed");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Настройки моделей" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectPointer(page.getByRole("tab", { name: "Демо" }));
    await expectPointer(page.getByRole("tab", { name: "OpenAI-compatible" }));
    await expectPointer(page.getByRole("button", { name: "Закрыть" }));
    await expectPointer(page.getByRole("button", { name: "Сохранить" }));
    await expectPointer(page.getByRole("button", { name: "Проверить подключение" }));

    await page.getByRole("tab", { name: "OpenAI-compatible" }).click();
    await expectCursor(page.getByLabel("Ключ"), "text");
    await expectPointer(page.getByRole("combobox", { name: "Официальный адрес" }));
    await page.getByRole("combobox", { name: "Официальный адрес" }).click();
    await expectPointer(page.getByRole("option", { name: "OpenRouter" }));
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  });

  test("documents and expenses controls use pointer and text cursors", async ({ page }) => {
    await loginAsDemo(page);
    await page.goto("/documents");
    await expect(page.getByRole("heading", { name: "Документы" })).toBeVisible();

    await expectPointer(page.locator("label").filter({ hasText: "Загрузить файл" }).first());
    await expectPointer(page.getByRole("button", { name: /Все/ }));
    await expectPointer(page.getByRole("button", { name: /Готовы/ }));
    await expectCursor(page.getByRole("textbox", { name: "Поиск по названию" }), "text");
    await expectPointer(page.getByRole("link", { name: "tarify-severnaya.pdf" }).first());

    await page.getByRole("button", { name: "Действия с tarify-severnaya.pdf" }).click();
    await expectPointer(page.getByRole("menuitem", { name: "Спросить по документу" }));
    await page.keyboard.press("Escape");

    await page.goto("/expenses");
    await expect(page.getByRole("heading", { name: "Расходы" })).toBeVisible();
    await expectPointer(page.getByRole("tab", { name: "Сегодня" }));
    await expectPointer(page.getByRole("tab", { name: "7 дней" }));
    await expectPointer(page.getByRole("link", { name: "Расходы" }));
  });

  test("enabled send button uses pointer after typing", async ({ page }) => {
    await loginAsDemo(page);
    await page.goto("/chat");
    const input = page.getByRole("textbox", { name: "Вопрос" });
    await input.fill("тест");
    await expect(page.getByRole("button", { name: "Отправить" })).toBeEnabled();
    await expectPointer(page.getByRole("button", { name: "Отправить" }));
    await expectCursor(input, "text");
  });
});
