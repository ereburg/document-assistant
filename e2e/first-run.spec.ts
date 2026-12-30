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
    const button = page.getByRole("button", { name: "Открыть пример" });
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
    const pending = page.getByRole("button", { name: /Открываем пример/ });
    await expect(pending).toBeDisabled();
    await page.keyboard.press("Enter");
    await expect.poll(() => submissions).toBe(1);
    login.resolve();
    await expect(page.getByRole("textbox", { name: "Вопрос по документам" })).toBeVisible({ timeout: 20000 });
    await expect(page.locator(".quote-card").first()).toContainText("214");
    expect(submissions).toBe(1);
  } finally {
    scripts.resolve();
    login.resolve();
  }
});

for (const width of [320, 1280]) {
  test("Один вход, один ответ, затем свои документы · " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    await page.emulateMedia({
      colorScheme: width === 320 ? "dark" : "light",
      reducedMotion: width === 320 ? "reduce" : "no-preference",
    });
    const requests: { provider: string; turn: { space: string; text: string } }[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/api/chat") requests.push(r.postDataJSON());
    });
    await page.goto("/");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await expect(page.getByText(/Доступ на 24 часа/)).toBeVisible();
    await expect(button("Как это работает")).toBeInViewport({ ratio: 1 });
    await expect(button("Открыть пример")).toBeInViewport({ ratio: 1 });
    await button("Открыть пример").click();
    const card = page.locator(".quote-card").first();
    await expect(card).toContainText("214", { timeout: 20000 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(card).toBeInViewport({ ratio: 1 });
    await card.click();
    await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" }).first()).toBeInViewport();
    await page.reload();
    await expect(card).toContainText("214");
    await button("К своим документам").click();
    await expect(page.locator(".quote-card")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Вопрос по документам" })).toHaveValue("");
    await expect(page.getByLabel("Прикрепить файл").first()).toBeAttached();
    expect(requests).toEqual([
      expect.objectContaining({
        provider: "demo",
        turn: expect.objectContaining({ space: "examples", text: "Где получить результаты анализов?" }),
      }),
    ]);
  });
}

test("Повтор первого примера после обрыва не создаёт вторую сессию", async ({ page }) => {
  let logins = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/auth/demo") logins++;
  });
  await page.route("**/api/chat", (r) => r.abort(), { times: 1 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Открыть пример" }).click();
  await page.getByRole("button", { name: "Повторить пример" }).click();
  await expect(page.locator(".quote-card").first()).toContainText("214");
  expect(logins).toBe(1);
});

test("Пропуск тура сохраняет черновик и не отправляет вопрос", async ({ page }) => {
  let questions = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/chat") questions++;
  });
  await page.goto("/login");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Как это работает").click();
  await button("Пропустить").click();
  const draft = page.getByRole("textbox", { name: "Вопрос по документам" });
  await draft.fill("Мой вопрос");
  await page.getByRole("button", { name: /Демо · 24 ч/ }).click();
  await button("Как это работает").click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(draft).toHaveValue("Мой вопрос");
  expect(questions).toBe(0);
});
