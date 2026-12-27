import { test, expect, type Page } from "@playwright/test";
function profiles(remaining: number, platform = "available") {
  const providers = ["assistant-default", "assistant-fast", "assistant-deep", "demo"].map((id) => ({
    id,
    label: id,
    configured: true,
    supportsTools: true,
    supportsUsage: true,
  }));
  return {
    providers,
    quota: {
      remaining,
      used: 5 - remaining,
      pending: 0,
      limit: 5,
      resetsAt: new Date(Date.now() + 30240000).toISOString(),
      platform,
    },
  };
}
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
for (const width of [390, 1360]) {
  test("guided first visit, local example, replay and Escape " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: width === 390 ? "reduce" : "no-preference",
    });
    await page.route("**/api/providers", (route) => route.fulfill({ json: profiles(5) }));
    const models: string[] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/api/chat")) models.push(r.postDataJSON().provider);
    });
    await page.goto("/login");
    await button(page, "Попробовать демо").click();
    await expect(page.getByText("5 вопросов к ИИ в день", { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath("intro.png"), animations: "disabled" });
    await button(page, "Показать за 3 шага").click();
    await expect(page.locator(".tour-focus")).toHaveCSS("opacity", "1");
    await button(page, /Далее/).click();
    await expect(page.locator(".tour-panel")).toContainText("Задайте вопрос");
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const ring = document.querySelector(".tour-focus")!.getBoundingClientRect();
          const box = document.querySelector(".ask-box")!.getBoundingClientRect();
          return Math.abs(ring.width - box.width - 8) < 2 && Math.abs(ring.y - box.y + 4) < 2;
        }),
      )
      .toBe(true);
    await page.screenshot({ path: info.outputPath("tour.png"), animations: "disabled" });
    await button(page, /Назад/).click();
    await button(page, /Далее/).click();
    await button(page, /Далее/).click();
    await button(page, "Открыть пример").click();
    await expect(page.locator(".quote-card").first()).toContainText("214");
    expect(models).toEqual(["demo"]);
    await page.reload();
    await expect(page.locator(".quote-card").first()).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto("/profile");
    await page.getByRole("link", { name: "Знакомство с Контекстом" }).click();
    await expect(page.locator(".tour-panel")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("textbox", { name: "Вопрос по документам" })).toBeFocused();
  });
  test("quota, cross-tab updates and explicit fallback " + width, async ({ page, context }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ colorScheme: width === 390 ? "light" : "dark" });
    let left = 3;
    await context.route("**/api/providers", (route) => route.fulfill({ json: profiles(left) }));
    await page.request.post("/api/auth/demo");
    await page.goto("/chat");
    const counter = button(page, /Вопросы к ИИ/);
    await counter.click();
    await expect(page.getByText("Осталось 3 из 5")).toBeVisible();
    await page.screenshot({ path: info.outputPath("quota.png"), animations: "disabled" });
    await page.keyboard.press("Escape");
    await expect(counter).toBeFocused();
    await page.getByRole("combobox").click();
    await expect(page.getByText("Режим ответа")).toBeInViewport();
    await page.screenshot({ path: info.outputPath("modes.png"), animations: "disabled" });
    await page.keyboard.press("Escape");
    const sibling = await context.newPage();
    await sibling.goto("/chat");
    await expect(button(sibling, /Вопросы к ИИ/)).toBeVisible();
    left = 1;
    await sibling.evaluate(() => localStorage.setItem("context-quota-refresh", "one"));
    await expect(page.getByRole("status").filter({ hasText: "Остался один" })).toBeVisible();
    const field = page.getByRole("textbox", { name: "Вопрос по документам" });
    await field.fill("Мой вопрос");
    left = 0;
    await sibling.evaluate(() => localStorage.setItem("context-quota-refresh", "zero"));
    await expect(page.getByText("Вопросы к ИИ закончились")).toBeVisible();
    await page.screenshot({ path: info.outputPath("limit.png"), animations: "disabled" });
    await button(page, "Продолжить в деморежиме").click();
    await expect(field).toHaveValue("Мой вопрос");
    await expect(counter).toHaveCount(0);
    await expect(sibling.getByRole("combobox")).toContainText("Демо");
    await sibling.close();
  });
}
test("a server quota race preserves the draft and never replays automatically", async ({ page }) => {
  await page.route("**/api/providers", (route) => route.fulfill({ json: profiles(3) }));
  let requests = 0;
  await page.route("**/api/chat", (route) => {
    requests++;
    return route.fulfill({
      status: 429,
      json: { error: { code: "platform_daily_limit", message: "Общий лимит" } },
    });
  });
  await page.request.post("/api/auth/demo");
  await page.goto("/chat");
  await expect(button(page, /Вопросы к ИИ/)).toBeVisible();
  const input = page.getByRole("textbox", { name: "Вопрос по документам" });
  await input.fill("Что в памятке?");
  await input.press("Enter");
  await expect(page.getByText("Общий лимит ИИ исчерпан")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(input).toHaveValue("Что в памятке?");
  expect(requests).toBe(1);
  await input.press("Enter");
  await expect(page.getByText("Общий лимит ИИ исчерпан")).toBeVisible();
  await button(page, "Продолжить в деморежиме").click();
  await expect(input).toHaveValue("Что в памятке?");
  expect(requests).toBe(2);
});

test("the model is unavailable before streaming and the question stays editable", async ({ page }) => {
  await page.route("**/api/providers", (route) => route.fulfill({ json: profiles(3) }));
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: "provider_unavailable", message: "Модель временно недоступна." } },
    }),
  );
  await page.request.post("/api/auth/demo");
  await page.goto("/chat");
  await expect(button(page, /Вопросы к ИИ/)).toBeVisible();
  const field = page.getByRole("textbox", { name: "Вопрос по документам" });
  await field.fill("Как пройти?");
  await field.press("Enter");
  await expect(page.getByText("Модель временно недоступна", { exact: true })).toBeVisible();
  await button(page, "Продолжить в деморежиме").click();
  await expect(field).toHaveValue("Как пройти?");
});

test("without shared credentials the key link explains personal accounts", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.request.post("/api/auth/demo");
  await page.goto("/chat");
  await page.getByRole("combobox", { name: "Провайдер" }).click();
  await expect(page.getByText("Локальный поиск по документам")).toBeVisible();
  await expect(button(page, /Вопросы к ИИ/)).toHaveCount(0);
  await page.getByRole("option", { name: "Подключить свой ключ" }).click();
  await expect(page.getByText("Свои ключи можно добавить в личном аккаунте.")).toBeVisible();
});
