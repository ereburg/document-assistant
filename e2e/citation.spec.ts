import { expect, test } from "@playwright/test";
import { loginAsDemo } from "./login";
test("search the library and verify the demo answer against its citation", async ({ page }) => {
  await loginAsDemo(page);
  await page.goto("/documents");
  const search = page.getByRole("searchbox").first();
  await search.fill("pravila");
  await expect(page.getByText("pravila-kliniki-severnaya.md").first()).toBeVisible();
  await page.goto("/chat");
  await page.getByRole("combobox", { name: "Провайдер" }).click();
  await page.getByRole("option", { name: "Демо" }).click();
  await page.getByRole("button", { name: "До которого часа открыта запись?" }).click();
  await page
    .getByRole("button", { name: /Источник/ })
    .first()
    .click();
  await expect(page.locator("blockquote,.pdf-text").first()).toBeVisible();
});

test("keyboard provider selection survives reload and Escape returns focus", async ({ page }) => {
  await loginAsDemo(page);
  const provider = page.getByRole("combobox", { name: "Провайдер" });
  await expect(provider).toContainText("Авто");
  await provider.press("Enter");
  const demo = page.getByRole("option", { name: "Демо" });
  await expect(demo).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(provider).toBeFocused();
  await provider.press("Enter");
  await demo.press("Enter");
  await expect(provider).toContainText("Демо");
  await page.reload();
  await expect(provider).toContainText("Демо");
});
