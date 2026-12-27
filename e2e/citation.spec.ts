import { expect, test } from "@playwright/test";
import { loginAsDemo } from "./login";

test("open the documents table and ask a question with a citation", async ({ page }) => {
  await loginAsDemo(page);
  await page.goto("/documents");
  await expect(page.getByRole("heading", { name: "Документы" })).toBeVisible();
  const search = page.getByRole("textbox", { name: "Поиск по названию" });
  const searchShadow = await search.evaluate((node) => getComputedStyle(node).boxShadow);
  await search.click();
  await expect.poll(async () => search.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe("none");
  await expect
    .poll(async () => search.evaluate((node) => getComputedStyle(node).boxShadow))
    .toBe(searchShadow);
  await expect(page.getByRole("link", { name: "pravila-kliniki-severnaya.md" }).first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText("готов").first()).toBeVisible();

  await page.goto("/chat");
  const question = page.getByRole("textbox", { name: "Вопрос" });
  const composer = page.locator("form[data-composer]");
  const composerBorder = await composer.evaluate((node) => getComputedStyle(node).borderTopColor);
  await question.click();
  await expect
    .poll(async () => question.evaluate((node) => getComputedStyle(node).outlineStyle))
    .toBe("none");
  await expect.poll(async () => question.evaluate((node) => getComputedStyle(node).boxShadow)).toBe("none");
  await expect
    .poll(async () => composer.evaluate((node) => getComputedStyle(node).borderTopColor))
    .toBe(composerBorder);
  await expect(composer).toHaveAttribute("data-keyboard-focus", "false");
  await page.getByRole("button", { name: "Модель" }).click();
  await expect(page.getByRole("menuitemradio", { name: /Демо/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await page.getByRole("button", { name: "До которого часа открыта запись?" }).click();
  await expect(page.getByRole("button", { name: /Цитата/ }).first()).toBeVisible({ timeout: 60_000 });
});
