import { expect, test } from "@playwright/test";

test("open the documents table and ask a question with a citation", async ({ page }) => {
  await page.goto("/documents");
  await expect(page.getByRole("heading", { name: "Документы" })).toBeVisible();
  await expect(page.getByRole("link", { name: "pravila-kliniki-severnaya.md" }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("готов").first()).toBeVisible();

  await page.goto("/chat");
  await page.getByRole("button", { name: "До которого часа открыта запись?" }).click();
  await expect(page.getByRole("button", { name: /Цитата/ }).first()).toBeVisible({ timeout: 60_000 });
});
