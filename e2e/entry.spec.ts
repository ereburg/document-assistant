import { test, expect } from "@playwright/test";

for (const width of [320, 390, 768, 1360]) {
  test("entry, examples and source " + width, async ({ page }, info) => {
    await page.setViewportSize({
      width,
      height: width === 320 ? 660 : width === 768 ? 1024 : width === 390 ? 844 : 860,
    });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    const calls: string[] = [];
    page.on("request", (r) => {
      if (["/api/auth/demo", "/api/chat"].includes(new URL(r.url()).pathname)) calls.push(r.url());
    });
    await page.goto("/login");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const start = button("Открыть пример");
    await expect(start).toBeEnabled();
    // A client CSS chunk can precede Tailwind preflight in Next, clearing the primary fill.
    await expect(start).toHaveAttribute("data-kind", "primary");
    await expect(start).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await page.evaluate(() => document.fonts.ready);
    for (const theme of ["light", "dark"]) {
      if (theme === "dark") await button("Тёмная тема").click();
      await page.screenshot({ path: info.outputPath(theme + ".png") });
      await expect(start).toBeInViewport({ ratio: 1 });
      expect(await page.locator(".entry").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      expect(await page.locator(".entry-response").evaluate((el) => getComputedStyle(el).animationName)).toBe(
        "none",
      );
    }
    await expect(page.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/ereburg/document-assistant",
    );
    const cite = button("Памятка пациента · стр. 2");
    await cite.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.locator(".entry-page img").evaluate((el: HTMLImageElement) => el.decode());
    await page.screenshot({ path: info.outputPath("source.png") });
    await page.keyboard.press("Escape");
    await expect(cite).toBeFocused();
    await button("Тарифы").click();
    await button("Тарифы · Приёмы").click();
    await expect(dialog.locator("mark")).toContainText("3 100 ₽");
    await button("Закрыть").click();
    await button("Нет данных").click();
    await expect(page.locator(".entry-response")).toContainText("нет номера");
    await expect(page.locator(".entry-cite")).toHaveCount(0);
    await button("Скан PDF").click();
    await expect(cite).toBeVisible();
    await button("О проекте").click();
    await expect(dialog.getByRole("link", { name: "Технический кейс" })).toHaveAttribute(
      "href",
      /docs\/portfolio.md/,
    );
    await page.keyboard.press("Escape");
    await button("Войти").click();
    await expect(page.locator("#login-email")).toBeVisible();
    await page.screenshot({ path: info.outputPath("account.png") });
    const pass = page.locator("#login-password");
    const toggle = button("Показать пароль");
    expect((await toggle.boundingBox())?.y).toBe((await pass.boundingBox())?.y);
    await toggle.click();
    await expect(pass).toHaveAttribute("type", "text");
    await page.keyboard.press("Escape");
    expect(calls).toEqual([]);
  });
}
test("preview reveals evidence before the answer and never replays after hover", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Открыть пример" })).toBeEnabled();
  const response = page.locator(".entry-response");
  await expect(response).toHaveCSS("animation-name", "entry-appear");
  const delays = await page.evaluate(() =>
    [
      getComputedStyle(document.querySelector(".entry-question")!),
      getComputedStyle(document.querySelector(".entry-paper mark")!, "::before"),
      getComputedStyle(document.querySelector(".entry-response")!),
    ].map((s) => parseFloat(s.animationDelay)),
  );
  expect(delays[1]).toBeGreaterThan(delays[0]);
  expect(delays[2]).toBeGreaterThan(delays[1]);
  await page.locator(".entry-question").hover();
  await page.mouse.move(0, 0);
  await expect(response).toHaveCSS("animation-name", "none");
  await page.getByRole("button", { name: "Тарифы", exact: true }).click();
  await page.locator(".entry-cite").focus();
  await expect(response).toHaveCSS("animation-name", "none");
});
