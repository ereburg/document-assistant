import { expect, type Page } from "@playwright/test";

// Tests that need an empty conversation start directly in the guest workspace.
export async function loginAsDemo(page: Page) {
  expect((await page.request.post("/api/auth/demo")).ok()).toBe(true);
  await page.goto("/chat");
  await expect(page.getByRole("textbox", { name: "Вопрос по документам" })).toBeVisible();
}
