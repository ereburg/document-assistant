import { test, expect } from "@playwright/test";
for (const width of [390, 1280]) {
  test("account, theme and private provider settings " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/login");
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Войти в Контекст" })).toBeVisible();
    await page.screenshot({ caret: "initial", path: info.outputPath("login.png") });
    await page.getByRole("link", { name: "Создать аккаунт" }).click();
    await page.locator("#register-name").fill("Анна Лесина");
    const email = crypto.randomUUID() + "@example.org";
    await page.locator("#register-email").fill(email);
    const password = "test-only-" + crypto.randomUUID();
    await page.locator("#register-password").fill(password);
    await page.getByRole("button", { name: "Зарегистрироваться" }).click();
    await page.waitForURL(/\/chat/);
    await expect(page.getByRole("heading", { name: "Спросите по документам" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Демо · 24 ч/ })).toHaveCount(0);
    if (width < 1024) await page.getByRole("button", { name: "Открыть меню" }).click();
    await page.getByRole("link", { name: "Профиль" }).click();
    await expect(page.getByText(email)).toBeVisible();
    await page.getByRole("banner").getByRole("button", { name: /тема/ }).click();
    await page.screenshot({ caret: "initial", path: info.outputPath("profile.png") });
    await page
      .getByRole("main")
      .locator("section")
      .getByRole("button", { name: /Ключи API/ })
      .click();
    await page.getByRole("button", { name: /YandexGPT/ }).click();
    await expect(page.getByLabel("Каталог")).toBeEditable();
    await page.getByRole("button", { name: /OpenRouter/ }).click();
    const key = "test-only-" + crypto.randomUUID();
    const transmitted: string[] = [];
    page.on("request", (request) => {
      if (
        [request.url(), request.postData(), JSON.stringify(request.headers())].some((item) =>
          item?.includes(key),
        )
      ) {
        transmitted.push(request.method() + " " + new URL(request.url()).pathname);
      }
    });
    await page.getByLabel("Новый ключ").fill(key);
    await page.getByRole("button", { name: "Проверить", exact: true }).click();
    await expect(page.getByText(/Сначала сохраните/)).toBeVisible();
    expect(transmitted).toEqual([]);
    await page.getByRole("button", { name: "Сохранить" }).click();
    await expect(page.getByText("Подключён")).toBeVisible();
    expect(await (await page.request.get("/api/settings/providers")).text()).not.toContain(key);
    await expect(page.getByLabel("Новый ключ")).toHaveValue("");
    await page.screenshot({ caret: "initial", path: info.outputPath("keys.png") });
    expect(await page.locator(".account-root").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    // Never submit fixture credentials to an external provider.
    await page.route("**/api/providers/test", (route) =>
      route.fulfill({ json: { ok: true, message: "Проверено" } }),
    );
    const probe = page.waitForRequest("**/api/providers/test");
    await page.getByRole("button", { name: "Проверить", exact: true }).click();
    expect((await probe).postDataJSON()).toEqual({ provider: "openrouter" });
    await expect(page.getByText("Проверено", { exact: true })).toBeVisible();
    expect(transmitted).toEqual(["PUT /api/settings/providers"]);
    expect(await page.content()).not.toContain(key);
    expect(
      await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie])),
    ).not.toContain(key);
    await page.getByRole("button", { name: "Удалить" }).click();
    await expect(page.getByText("Ключ удалён")).toBeVisible();
    await page.getByRole("button", { name: "Выйти", exact: true }).click();
    await page.waitForURL(/\/login/);
    expect((await page.request.get("/api/documents")).status()).toBe(401);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await page.locator("#login-email").fill(email);
    await page.locator("#login-password").fill(password);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await page.waitForURL(/\/chat/);
    const session = await page.request.get("/api/auth/get-session");
    expect((await session.json()).user.email).toBe(email);
  });
}
