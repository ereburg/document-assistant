import { test, expect, type Page } from "@playwright/test";

const target = "/documents?tab=files&q=a%26b";

async function openAuthPage(page: Page, path: string) {
  // The server-rendered button is visible before hydration attaches its click handler.
  await page.goto(path);
  await expect(
    page.getByRole("button", { name: path === "/login" ? "Открыть пример" : "Продолжить в демо" }),
  ).toBeEnabled();
}

test("mobile demo recovers from network and service errors without losing the destination", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openAuthPage(page, target);
  const demo = page.getByRole("button", { name: "Продолжить в демо" });
  await page.route("**/api/auth/demo", (route) => route.abort(), { times: 1 });
  await demo.click();
  await expect(page.getByText("Демо-вход недоступен")).toBeVisible();
  await expect(demo).toBeEnabled();
  await page.route("**/api/auth/demo", (route) => route.fulfill({ status: 503 }), { times: 1 });
  await demo.click();
  await expect(page.getByText("Сервис временно недоступен. Попробуйте позже.")).toBeVisible();
  await expect(demo).toBeEnabled();
  await demo.click();
  await page.waitForURL((url) => url.pathname + url.search === target);
  await expect(page.getByText("Демо-вход недоступен")).toHaveCount(0, { timeout: 1500 });
});

test("registration and email login preserve credentials for retry and return to the requested page", async ({
  page,
  context,
}) => {
  const email = crypto.randomUUID() + "@example.org";
  const password = "test-only-" + crypto.randomUUID();
  for (const signup of [true, false]) {
    await openAuthPage(page, target);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    if (signup) {
      await page.getByRole("link", { name: "Создать аккаунт" }).click();
      await page.locator("#register-name").fill("Анна Лесина");
    }
    const prefix = signup ? "#register" : "#login";
    await page.locator(prefix + "-email").fill(email);
    await page.locator(prefix + "-password").fill(password);
    const submit = (signup ? page : page.getByRole("dialog", { name: "Войти в Контекст" })).getByRole(
      "button",
      { name: signup ? "Зарегистрироваться" : "Войти", exact: true },
    );
    await page.route(signup ? "**/api/auth/sign-up/email" : "**/api/auth/sign-in/email", (r) => r.abort(), {
      times: 1,
    });
    await submit.click();
    await expect(page.getByText("Проверьте соединение и попробуйте ещё раз.")).toBeVisible();
    await expect(page.locator(prefix + "-password")).toHaveValue(password);
    await submit.click();
    await page.waitForURL((url) => url.pathname + url.search === target);
    await context.clearCookies();
  }
});

test("OAuth retries with local success and cancellation destinations", async ({ page }) => {
  await page.route("**/api/auth/providers", (r) => r.fulfill({ json: { github: true, google: true } }));
  await page.route("**/api/auth/sign-in/social", (r) => r.abort());
  await openAuthPage(page, target);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await page.getByRole("link", { name: "Создать аккаунт" }).click();
  await page.getByRole("link", { name: /Уже есть аккаунт/ }).click();
  const button = page.getByRole("button", { name: "Войти через GitHub" });
  await button.click();
  await expect(page.getByText("Не удалось начать вход")).toBeVisible();
  const started = page.waitForRequest("**/api/auth/sign-in/social");
  await button.click();
  const body = (await started).postDataJSON();
  expect(body.callbackURL).toBe(target);
  expect(new URL(body.errorCallbackURL).searchParams.get("next")).toBe(target);
});

test("a stalled request times out and releases the demo button", async ({ page }) => {
  await page.addInitScript(() => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = (ms) => timeout(ms === 20000 ? 100 : ms);
  });
  await page.route("**/api/auth/demo", async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await r.abort();
  });
  await openAuthPage(page, "/login");
  const button = page.getByRole("button", { name: "Открыть пример" });
  await button.click();
  await expect(page.getByText("Сервер долго не отвечает. Попробуйте ещё раз.")).toBeVisible();
  await expect(button).toBeEnabled();
});

test("Ошибки авторизации связаны с полями и снимаются после исправления", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await openAuthPage(page, target);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Войти в Контекст" });
  const email = page.locator("#login-email");
  const password = page.locator("#login-password");
  await form.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAccessibleDescription("Введите корректный email");
  await expect(password).toHaveAccessibleDescription(/не короче 8 символов/);
  await email.fill("demo@example.org");
  await expect(email).not.toHaveAttribute("aria-describedby");
  await expect(email).toHaveAttribute("aria-invalid", "false");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await password.fill("test-only");
  await form.getByRole("button", { name: "Показать пароль" }).click();
  await expect(password).toHaveValue("test-only");
  await expect(form.getByRole("alert")).toHaveCount(0);
  expect(await form.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByRole("link", { name: "Создать аккаунт" }).click();
  await page.getByRole("button", { name: "Зарегистрироваться", exact: true }).click();
  await expect(page.locator("#register-name")).toHaveAccessibleDescription("Укажите имя");
});
