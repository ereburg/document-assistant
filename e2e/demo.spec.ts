import { expect, test } from "@playwright/test";
for (const width of [390, 1360]) {
  test("demo questions, original scan and retry " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 850 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light", reducedMotion: "reduce" });
    expect((await page.request.post("/api/auth/demo")).ok()).toBe(true);
    await page.goto("/chat");
    const badge = page.getByRole("button", { name: /Демо · 24 ч/ });
    await badge.click();
    await expect(page.getByRole("dialog", { name: "Деморежим" })).toContainText("провайдеру");
    await page.keyboard.press("Escape");
    await expect(badge).toBeFocused();
    const provider = page.getByRole("combobox", { name: "Провайдер" });
    await provider.click();
    await page.getByRole("option", { name: "Демо", exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath("first.png") });
    await page.getByRole("button", { name: /Где получить/ }).click();
    const quote = page.locator(".quote-card").first();
    await expect(quote).toContainText("кабинете 214");
    await expect(quote).toContainText("Памятка пациента");
    await expect(page.getByRole("heading", { name: "Выдача результатов", exact: true })).toBeVisible();
    await quote.press("Enter");
    await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" }).first()).toBeInViewport();
    await page.screenshot({ path: info.outputPath("scan.png") });
    await page.keyboard.press("Escape");
    await expect(quote).toBeFocused();
    await page.reload();
    await expect(quote).toContainText("Памятка пациента");
    await page.getByRole("button", { name: "Другие примеры" }).click();
    await page.getByRole("button", { name: /Какой телефон/ }).click();
    await expect(page.locator(".answer")).toContainText(/в документах этого нет/i);
    await expect(page.locator(".quote-card")).toHaveCount(0);
    await page.getByRole("button", { name: /Сколько стоит приём невролога/ }).click();
    await expect(page.locator(".quote-card")).toContainText("Тарифы клиники");
    await expect(page.locator(".answer").last()).toContainText("3 100");
    await expect(page.locator(".answer").last()).not.toContainText("2 400");
  });
}
