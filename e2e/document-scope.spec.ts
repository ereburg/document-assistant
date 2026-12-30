import { expect, test, type Page } from "@playwright/test";
import { loginAsDemo } from "./login";

async function openPersonal(page: Page) {
  await page.addInitScript(() => sessionStorage.setItem("da-library-space", "personal"));
  await loginAsDemo(page);
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "light dark");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light dark");
  await page.getByRole("button", { name: "Мои документы · Выбрать документы" }).click();
  return page.getByRole("dialog", { name: "Область поиска" });
}

for (const theme of ["light", "dark"] as const) {
  test("Пустой чат · до загрузки файла нет запросов и ложных подсказок · " + theme, async ({ page }) => {
    await page.setViewportSize({
      width: theme === "light" ? 320 : 420,
      height: theme === "light" ? 568 : 746,
    });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => sessionStorage.setItem("da-library-space", "personal"));
    let queries = 0;
    await page.route("**/api/chat", (route) => {
      queries++;
      return route.abort();
    });
    await loginAsDemo(page);
    const add = page.getByRole("button", { name: "Добавить документ", exact: true });
    const examples = page.getByRole("button", { name: "Перейти к примерам" });
    await expect(add).toBeInViewport({ ratio: 1 });
    await expect(examples).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: /Какие документы доступны|О чём эти документы/ }),
    ).toHaveCount(0);
    const field = page.getByRole("textbox", { name: "Вопрос по документам" });
    await field.fill("Мой черновик");
    await field.press("Enter");
    await expect(field).toHaveValue("Мой черновик");
    await expect(page.getByRole("button", { name: "Спросить" })).toBeDisabled();
    const chooser = page.waitForEvent("filechooser");
    await add.click();
    await (await chooser).setFiles([]);
    await examples.click();
    await expect(page.getByRole("button", { name: /Где получить результаты/ })).toBeVisible();
    expect(queries).toBe(0);
  });
}

test("Пустая библиотека · переход к примерам и загрузка из шторки", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const dialog = await openPersonal(page);
  const add = dialog.getByRole("button", { name: "Добавить документ" });
  const examples = dialog.getByRole("button", { name: "Перейти к примерам" });
  await expect(add).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Мои документы" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: /Применить|Весь раздел/ })).toHaveCount(0);
  await expect(dialog).toHaveCSS("border-bottom-width", "0px");
  const a = await add.boundingBox(),
    b = await examples.boundingBox();
  expect(a?.x).toEqual(b?.x);
  expect(a?.width).toEqual(b?.width);
  expect(
    await dialog.evaluate((el) => el.scrollWidth === el.clientWidth && el.scrollHeight === el.clientHeight),
  ).toBe(true);
  await examples.click();
  await expect(page.getByRole("button", { name: "Примеры · Выбрать документы" })).toBeVisible();
  await page.getByRole("button", { name: "Открыть меню" }).click();
  await page.getByRole("button", { name: "Мои документы", exact: true }).click();
  await page.getByRole("button", { name: "Мои документы · Выбрать документы" }).click();
  const chooser = page.waitForEvent("filechooser");
  await add.click();
  await (
    await chooser
  ).setFiles({
    name: "Вопрос.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("Запись на приём в кабинете 517."),
  });
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/documents$/);
  await expect(page.getByText("Вопрос.md", { exact: true }).first()).toBeVisible();
});

test("Обработка, ошибка и готовность различаются без повторного открытия", async ({ page }) => {
  let status = "parsing";
  await page.route("**/api/documents", (route) =>
    route.fulfill({
      json: {
        documents: [
          {
            id: crypto.randomUUID(),
            title: "Договор.pdf",
            demo: false,
            status,
            mime: "application/pdf",
            error: null,
            createdAt: "",
            sizeBytes: 500,
            pageCount: 1,
          },
        ],
      },
    }),
  );
  const dialog = await openPersonal(page);
  await expect(dialog).toContainText("Идёт обработка");
  await expect(page.locator('p[aria-live="polite"]', { hasText: "Отправить вопрос можно" })).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Применить" })).toHaveCount(0);
  status = "failed";
  await expect(dialog).toContainText("Не удалось обработать файлы");
  await expect(dialog.getByRole("link", { name: "Открыть документы" })).toHaveAttribute("href", "/documents");
  await page.keyboard.press("Escape");
  status = "parsing";
  await page.getByRole("button", { name: "Мои документы · Выбрать документы" }).click();
  await expect(dialog).toContainText("Идёт обработка");
  status = "ready";
  await expect(dialog.getByRole("checkbox", { name: "Договор.pdf" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Применить" })).toBeDisabled();
});
