import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
test("Длинный вопрос не прячет ожидание и отмену за полем ввода", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const start = Date.UTC(2026, 0, 1);
  await page.clock.install({ time: start });
  await page.goto("/?demo=1");
  await page.clock.pauseAt(start + 60_000);
  await button(page, "Открыть пример").click();
  await button(page, "Показать сразу").click();
  const input = page.getByLabel("Вопрос по PDF");
  const question = "Подскажите, пожалуйста, ".repeat(18) + "сколько стоит первичный приём терапевта?";
  await input.fill(question);
  await input.press("Enter");
  await expect(page.locator(".demo-phase")).toBeInViewport({ ratio: 1 });
  const cancel = button(page, "Отменить");
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await cancel.click();
  await expect(input).toHaveValue(question);
});
for (const width of [390, 1360]) {
  test("демо · ожидание, отмена, уточнение и цитата · " + width, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    const shot = async (name: string) =>
      page.screenshot({
        path: ".cache/screens/" + width + "demo-" + name + "-" + browserName + ".png",
        animations: "disabled",
      });
    // Keep screenshots and clicks inside their playback phase even on a busy CI runner.
    const start = Date.UTC(2026, 0, 1);
    await page.clock.install({ time: start });
    await page.goto("/?demo=1");
    const click = (name: string) => button(page, name).click();
    await expect(page.locator(".demo-banner")).toBeVisible();
    await page.clock.pauseAt(start + 60_000);
    await click("Открыть пример");
    await expect(page.locator(".demo-phase")).toContainText("Ищу в документах");
    const send = button(page, "Найти ответ");
    await expect(send).toBeDisabled();
    await expect(send).toHaveAttribute("aria-busy", "true");
    await expect(send).toHaveAttribute("type", "submit");
    await shot("wait");
    await page.clock.runFor(1000);
    await expect(page.locator(".demo-phase")).toContainText("Проверяю источники");
    await page.clock.runFor(900);
    await expect(page.locator(".streaming")).toContainText("Результаты");
    await expect(page.locator(".quote")).toHaveCount(0);
    await shot("stream");
    await click("Отменить");
    await expect(page.locator(".intro")).toBeVisible();
    await page.reload();
    await expect(page.locator(".intro")).toBeVisible();
    await click("Открыть пример");
    await click("Показать сразу");
    await expect(page.locator(".answer")).toContainText("214");
    await click("Цитата 1");
    await expect(page.locator(".ocr-layer mark").first()).toBeVisible();
    await click("Вернуться к ответу");
    await page.clock.runFor(50);
    await expect(button(page, "Цитата 1")).toBeFocused();
    const input = page.getByLabel("Вопрос по PDF");
    await input.fill("Сколько стоит первичный приём терапевта?");
    await input.press("Enter");
    await expect(page.locator(".playing")).toBeVisible();
    await click("Отменить");
    await expect(input).toHaveValue("Сколько стоит первичный приём терапевта?");
    await input.press("Enter");
    await page.clock.resume();
    await expect(page.locator(".quote")).toHaveCount(2);
    await expect(page.locator(".answer").last()).toContainText("2 400");
    await expect(page.locator(".quote .kui-index").last()).toHaveText("1");
    await expect(page.locator(".bubble").last()).toBeInViewport();
    await shot("done");
    await page.reload();
    await expect(page.locator(".answer")).toHaveCount(2);
    await expect(page.locator(".playing")).toHaveCount(0);
    await page.locator(".demo-banner").click();
    await shot("settings");
    await page.getByRole("switch").click();
    await click("Готово");
    await expect(page.locator(".demo-banner")).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has("demo")).toBe(false);
    await input.fill("А повторный?");
    await input.press("Enter");
    await expect(page.locator(".answer").last()).toContainText("1 900", { timeout: 1500 });
  });
}
test("настройки · локальный выбор, смена экрана, уменьшенное движение", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/");
  const click = (name: string) => button(page, name).click();
  await expect(page.locator(".demo-banner")).toHaveCount(0);
  await click("Меню");
  await click("Настройки");
  const toggle = page.getByRole("switch", { name: "Показывать ответ постепенно" });
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toHaveAccessibleDescription(/на устройстве/);
  await toggle.press("Space");
  await expect(toggle).toBeChecked();
  await toggle.press("Space");
  await expect(toggle).not.toBeChecked();
  await page.getByText("Показывать ответ постепенно", { exact: true }).click();
  await expect(toggle).toBeChecked();
  await click("Готово");
  await page.reload();
  await expect(page.locator(".demo-banner")).toBeVisible();
  await click("Открыть пример");
  await expect(page.locator(".playing")).toBeVisible();
  await click("Меню");
  await click("Документы");
  await expect(page.locator(".playing")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await click("Открыть пример");
  await expect(page.locator(".answer")).toContainText("214", { timeout: 1500 });
  await expect(page.locator(".playing")).toHaveCount(0);
  await click("Другие примеры");
  await page.getByRole("button", { name: /Если ответа нет/ }).click();
  await expect(page.locator(".answer")).toContainText("Совпадений не найдено");
  await expect(page.locator(".quote")).toHaveCount(0);
});

for (const width of [320, 1280]) {
  test("пример → свои документы → пример без сброса " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
    await page.goto("/");
    const click = (name: string) => button(page, name).click();
    await click("Открыть пример");
    await expect(page.locator(".answer")).toContainText("214");
    await click("К своим PDF");
    await expect(page.getByRole("heading", { name: "Мои документы" })).toBeVisible();
    await expect(page.getByText("Здесь будут ваши PDF")).toBeVisible();
    if (width === 320) await click("Меню");
    await click("Настройки");
    await expect(page.getByRole("switch", { name: "Показывать ответ постепенно" })).not.toBeChecked();
    await click("Готово");
    if (width === 320 && (await button(page, "Меню").isVisible())) await click("Меню");
    await click("Примеры");
    if (width === 320 && (await button(page, "Меню").isVisible())) await click("Меню");
    await click("Где получить результаты анализов?");
    await expect(page.locator(".answer")).toContainText("214");
    await expect(page.locator(".demo-banner")).toHaveCount(0);
  });
}
