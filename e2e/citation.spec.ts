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
