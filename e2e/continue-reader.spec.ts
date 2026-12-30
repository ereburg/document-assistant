import { test, expect } from "@playwright/test";

for (const width of [320, 390, 768, 1280]) {
  for (const colorScheme of ["dark", "light"] as const) {
    test("Проверка источника и возврат · " + width + " " + colorScheme, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto("/login");
      await page.getByRole("button", { name: "Открыть пример" }).click();
      const card = page.locator(".quote-card").first();
      await expect(card).toContainText("214", { timeout: 20000 });
      const field = page.getByRole("textbox", { name: "Вопрос по документам" });
      await field.fill("Часы работы");
      const requests = { original: 0, ocr: 0 };
      page.on("request", (r) => {
        if (r.url().endsWith("/original")) requests.original++;
        if (r.url().includes("/ocr?page=")) requests.ocr++;
      });
      const now = Date.now();
      await card.press("Enter");
      const mark = page.locator(".ocr-layer mark").filter({ hasText: "214" }).first();
      await expect(mark).toBeInViewport();
      console.log("reader-ms", width, colorScheme, Date.now() - now, requests.original, requests.ocr);
      await page.getByRole("tab", { name: "Распознанный текст" }).click({ clickCount: 2 });
      await expect(page.locator(".transcript mark")).toBeInViewport();
      await expect(page.getByRole("region", { name: "Текст страницы" })).toHaveCount(1);
      expect(requests).toEqual({ original: 1, ocr: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.getByRole("button", { name: "Вернуться к ответу" }).click();
      await expect(card).toBeFocused();
      await expect(field).toHaveValue("Часы работы");
    });
  }
}
