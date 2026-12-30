import { expect, test, type Locator } from "@playwright/test";

for (const [width, height] of [
  [320, 568],
  [844, 390],
]) {
  test("Шторка режима и первый ответ · " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light", reducedMotion: "reduce" });
    expect((await page.request.post("/api/auth/demo")).ok()).toBe(true);
    await page.goto("/chat");
    const trigger = page.getByRole("combobox", { name: "Провайдер" });
    await expect(trigger).toBeVisible();
    const picker = (await trigger.boundingBox())!;
    const send = (await page.getByRole("button", { name: "Спросить", exact: true }).boundingBox())!;
    expect(picker.height).toBeGreaterThanOrEqual(44);
    expect(send.x - picker.x - picker.width).toBeGreaterThanOrEqual(12);
    await trigger.click();
    const sheet = page.locator('[data-slot="select-content"]');
    await expect(sheet).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(box.x).toBe(0);
    expect(box.width).toBe(width);
    expect(box.y + box.height).toBeCloseTo(height, 0);
    await expect(sheet).toHaveCSS("border-bottom-width", "0px");
    await page.getByRole("option", { name: "Демо", exact: true }).click();
    await page.getByRole("button", { name: /Где получить/ }).click();
    const answer = page.locator(".answer").first();
    await expect(answer).toContainText("214");
    await expect(answer).toBeInViewport({ ratio: 0.98 });
    await expect(page.locator(".ask-box")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(page.locator(".ask-box")).toHaveCSS("box-shadow", "none");
  });
}

async function checkSurface(node: Locator) {
  await expect(node).toBeVisible();
  const style = await node.evaluate((el) => {
    const css = getComputedStyle(el);

    return {
      line: css.borderTopColor,
      text: css.color,
      shadow: css.boxShadow,
      width: css.borderTopWidth,

      animation: css.animationName,
    };
  });
  expect(style.line).not.toBe(style.text);
  expect(style.width).toBe("1px");
  expect(style.shadow).not.toBe("none");
  await expect(node).toBeInViewport({ ratio: 0.99 });
  await expect.poll(() => node.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  return style;
}
for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [360, 1280]) {
    test(`surfaces ${colorScheme} ${width}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme, reducedMotion: width === 360 ? "reduce" : "no-preference" });
      await page.addInitScript((theme) => localStorage.setItem("theme", theme), colorScheme);
      expect((await page.request.post("/api/auth/demo")).ok()).toBe(true);
      await page.goto("/chat");
      await expect(page.getByRole("textbox").first()).toBeVisible();
      const tip = page.getByRole("tooltip");
      await page.locator('label[aria-label="Прикрепить файл"]').hover();
      await expect(tip).toHaveText("Прикрепить файл");
      await page.keyboard.press("Escape");
      await expect(tip).toHaveCount(0);
      const file = page.locator('label[aria-label="Прикрепить файл"] input[type="file"]');
      await page.mouse.move(2, 2);
      await page.keyboard.press("Tab");
      await file.focus();
      await expect(tip).toHaveText("Прикрепить файл");
      await page.keyboard.press("Escape");
      await expect(file).toBeFocused();
      if (width === 1280) {
        const docs = page
          .getByRole("navigation", { name: "Основная навигация" })
          .getByRole("link", { name: "Документы" });
        await docs.focus();
        await expect(tip).toHaveText("Документы");
        await expect(docs).toHaveAccessibleDescription("");
        await page.keyboard.press("Escape");
        await expect(docs).toBeFocused();
      }
      const trigger = page.getByRole("combobox", { name: "Провайдер" });
      await trigger.press("Enter");
      const menu = page.locator('[data-slot="select-content"]');
      await expect(page.getByRole("option", { name: "Демо" })).toBeVisible();
      const base = await checkSurface(menu);
      if (width === 360) {
        expect(base.animation).toBe("none");
        expect((await page.getByRole("option").first().boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ path: info.outputPath("provider.png"), animations: "disabled" });
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveCSS("outline-style", "solid");
      await expect(trigger).toHaveCSS("outline-width", "2px");
      await page.goto("/documents");
      const name = "Регламент_приёма_на_следующий_календарный_год.md";
      await page
        .locator('input[type="file"]')
        .first()
        .setInputFiles({
          name,
          mimeType: "text/markdown",
          buffer: Buffer.from("Запись открыта до 20:00. Первичный приём занимает 30 минут."),
        });
      const toast = page.locator('[data-slot="toast"]');
      await expect(toast).toContainText(name);
      expect((await checkSurface(toast)).line).toBe(base.line);
      await page.screenshot({ path: info.outputPath("toast.png"), animations: "disabled" });
      await toast.focus();
      await toast.getByRole("button", { name: "Закрыть уведомление" }).click();
      await expect(toast).toBeHidden();
      const actions = page.getByRole("button", { name: "Действия с файлом «" + name + "»" });
      await actions.click();
      expect((await checkSurface(page.getByRole("menu"))).line).toBe(base.line);
      await page.screenshot({ path: info.outputPath("actions.png"), animations: "disabled" });
      await page.getByRole("menuitem", { name: "Удалить" }).click();
      const dialog = page.getByRole("dialog");
      expect((await checkSurface(dialog)).line).toBe(base.line);
      const cancel = dialog.getByText("Отмена");
      await expect(cancel).toBeFocused();
      if (width === 360) expect((await cancel.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: info.outputPath("dialog.png"), animations: "disabled" });
      await page.keyboard.press("Escape");
      await expect(actions).toBeFocused();
    });
  }
}
