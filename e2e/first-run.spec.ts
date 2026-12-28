import { test, expect } from "@playwright/test";

test("demo entry only accepts clicks when ready and submits once", async ({ page }) => {
  const scripts = Promise.withResolvers<void>();
  const login = Promise.withResolvers<void>();
  let submissions = 0;
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.route("**/api/auth/demo", async (route) => {
    submissions++;
    await login.promise;
    await route.continue();
  });
  try {
    await page.goto("/login", { waitUntil: "commit" });
    const button = page.getByRole("button", { name: "Попробовать демо" });
    await expect(button).toBeVisible();
    expect(await button.isDisabled()).toBe(true);
    const account = page.getByRole("banner").getByRole("button", { name: "Войти", exact: true });
    await expect(account).toBeVisible();
    expect(await account.isDisabled()).toBe(true);
    scripts.resolve();
    await expect(button).toBeEnabled({ timeout: 20000 });
    await account.click();
    await expect(page.getByRole("heading", { name: "Войти в Контекст" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(account).toBeFocused();
    await button.press("Enter");
    const pending = page.getByRole("button", { name: /Открываем демо/ });
    await expect(pending).toBeDisabled();
    await page.keyboard.press("Enter");
    await expect.poll(() => submissions).toBe(1);
    login.resolve();
    await page.getByRole("button", { name: "Без тура" }).click();
    await expect(page.getByRole("textbox", { name: "Вопрос по документам" })).toBeVisible({ timeout: 20000 });
    expect(submissions).toBe(1);
  } finally {
    scripts.resolve();
    login.resolve();
  }
});
