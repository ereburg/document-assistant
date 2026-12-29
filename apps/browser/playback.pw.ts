import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
for (const width of [390, 1360]) {
  test("демо · ожидание, отмена, уточнение и цитата · " + width, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    const shot = async (name: string) =>
      page.screenshot({
        path: ".cache/screens/" + width + "demo-" + name + "-" + browserName + ".png",
        animations: "disabled",
      });
    await page.goto("/?demo=1");
    const click = (name: string) => button(page, name).click();
    await expect(page.locator(".demo-banner")).toBeVisible();
    await click("Открыть пример");
    await expect(page.locator(".demo-phase")).toContainText("Ищу в документах");
    await expect(page.locator("form .send")).toBeDisabled();
    await shot("wait");
    await expect(page.locator(".demo-phase")).toContainText("Проверяю источники");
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
    const input = page.getByLabel("Вопрос по PDF");
    await input.fill("Сколько стоит первичный приём терапевта?");
    await input.press("Enter");
    await click("Отменить");
    await expect(input).toHaveValue("Сколько стоит первичный приём терапевта?");
    await input.press("Enter");
    await expect(page.locator(".quote")).toHaveCount(2);
    await expect(page.locator(".answer").last()).toContainText("2 400");
    await expect(page.locator(".quote .source-index").last()).toHaveText("1");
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
  const toggle = page.getByRole("switch", { name: "Демонстрационный режим" });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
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
