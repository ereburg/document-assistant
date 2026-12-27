import type { Page } from "@playwright/test";

export async function loginAsDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Попробовать демо" }).click();
  await page.getByRole("button", { name: "Без тура" }).click();
  await page.waitForURL(/\/chat/);
}
