import type { Page } from "@playwright/test";

export async function loginAsDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Войти в демо" }).click();
  await page.waitForURL(/\/chat/);
}
