import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const badge = (page: Page) => page.getByRole("button", { name: /Демо · 24 ч/ });

async function visit(page: Page, width: number) {
  await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
  await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
  await page.goto("/");
  await button(page, "Открыть пример").click();
  await expect(badge(page)).toBeVisible();
}

async function profile(page: Page) {
  if (page.viewportSize()!.width < 1024) await button(page, "Открыть меню").click();
  await page.getByRole("link", { name: "Профиль" }).click();
  await expect(page.getByText("Временная сессия")).toBeVisible();
}

for (const width of [320, 1280]) {
  test(
    "выход через Демо сохраняет чат при отмене и позволяет повторить при 503 · " + width,
    async ({ page }) => {
      await visit(page, width);
      await expect(page.locator(".quote-card").first()).toContainText("214");
      await badge(page).click();
      const info = page.getByRole("dialog", { name: "Деморежим" });
      const exit = info.getByRole("button", { name: "Выйти из демо" });
      const prompt = page.getByRole("dialog", { name: "Выйти из демо?" });
      await exit.click();
      await expect(prompt).toContainText("потеряете доступ");
      await button(page, "Отмена").click();
      await expect(exit).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator(".quote-card").first()).toContainText("214");
      await badge(page).click();
      await exit.click();
      await page.route(
        "**/api/auth/sign-out",
        (route) => route.fulfill({ status: 503, json: { message: "Unavailable" } }),
        { times: 1 },
      );
      await prompt.getByRole("button", { name: "Выйти из демо" }).click();
      await expect(prompt.getByRole("alert")).toContainText("Сессия всё ещё активна");
      await expect(page).toHaveURL(/\/chat/);
      expect((await page.request.get("/api/documents")).status()).toBe(200);
      await button(page, "Повторить").click();
      await expect(page).toHaveURL(/\/login/);
      expect((await page.request.get("/api/documents")).status()).toBe(401);
      await page.goBack();
      // If the app was the first entry, Back can also leave it entirely.
      await expect(page).not.toHaveURL(/\/(chat|profile)(?:[?#]|$)/);
      await expect(page.locator(".quote-card")).toHaveCount(0);
      expect((await page.request.get("/api/documents")).status()).toBe(401);
    },
  );

  test(
    "переход к форме входа из профиля и завершение второй вкладки · " + width,
    async ({ page, context }) => {
      await visit(page, width);
      await profile(page);
      await expect(button(page, "Выйти из демо")).toHaveAttribute("data-danger", "");
      await expect(button(page, "Выйти из демо")).toBeInViewport({ ratio: 1 });
      const other = await context.newPage();
      await other.goto("/");
      await profile(other);
      await page.bringToFront();
      await page.getByRole("tab", { name: "Ключи API" }).click();
      await button(page, "Войти в аккаунт").click();
      await expect(page.getByRole("dialog")).toContainText("не перенесутся");
      await button(page, "Отмена").click();
      await expect(page.getByText("Свои ключи можно добавить в личном аккаунте.")).toBeVisible();
      await button(page, "Войти в аккаунт").click();
      await expect(button(page, "Завершить демо")).toHaveAttribute("data-kind", "destructive");
      await button(page, "Завершить демо").click();
      await expect(page.getByRole("dialog", { name: "Войти в Контекст" })).toBeVisible();
      await other.bringToFront();
      await expect(other).toHaveURL(/\/login/);
      await expect(other.getByRole("status").filter({ hasText: "Сессия завершена" })).toBeVisible();
      await other.close();
    },
  );
}

test("потерянный ответ после завершения сессии проверяется до повторного выхода", async ({ page }) => {
  await visit(page, 390);
  await profile(page);
  await button(page, "Выйти из демо").click();
  await page.route("**/api/auth/sign-out", async (route) => {
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort("failed");
  });
  await page.getByRole("dialog").getByRole("button", { name: "Выйти из демо" }).click();
  await expect(button(page, "Открыть пример")).toBeVisible();
  expect((await page.request.get("/api/documents")).status()).toBe(401);
});

test("нет ответа ни на выход, ни на проверку сессии", async ({ page }) => {
  await visit(page, 390);
  await badge(page).click();
  await button(page, "Выйти из демо").click();
  const prompt = page.getByRole("dialog", { name: "Выйти из демо?" });
  await page.route("**/api/auth/sign-out", (route) => route.abort(), { times: 1 });
  await page.route("**/api/auth/get-session*", (route) => route.abort(), { times: 1 });
  await prompt.getByRole("button", { name: "Выйти из демо" }).click();
  await expect(prompt.getByRole("alert")).toContainText("Сессия может оставаться активной");
  await expect(page).toHaveURL(/\/chat/);
  await button(page, "Повторить").click();
  await expect(button(page, "Открыть пример")).toBeVisible();
  expect((await page.request.get("/api/documents")).status()).toBe(401);
});
