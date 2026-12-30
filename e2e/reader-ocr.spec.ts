import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

async function open(page: Page) {
  await page.goto("/login");
  await button(page, "Открыть пример").click();
  const card = page.locator(".quote-card").first();
  await expect(card).toContainText("214", { timeout: 20000 });
  const field = page.getByRole("textbox", { name: "Вопрос по документам" });
  await field.fill("Часы работы");
  const y = (await card.boundingBox())!.y;
  await card.press("Enter");
  return { card, field, y };
}

for (const width of [320, 390, 1280]) {
  test("OCR · сверка цитаты, копирование и возврат " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await page.emulateMedia({
      colorScheme: width === 390 ? "light" : "dark",
      reducedMotion: width === 320 ? "reduce" : "no-preference",
    });
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (value: string) => {
            document.body.dataset.copied = value;
          },
        },
      }),
    );
    const { card, field, y } = await open(page);
    const mark = page.locator(".ocr-layer mark").filter({ hasText: "214" }).first();
    await expect(mark).toBeInViewport();
    await tab(page, "Оригинал").press("ArrowRight");
    const transcript = page.getByRole("region", { name: "Текст страницы" });
    await expect(transcript.locator("mark")).toContainText("214");
    await expect(transcript.locator("mark")).toBeInViewport();
    await expect(page.getByText("Возможны ошибки. Сверьте с оригиналом.")).toBeVisible();
    await button(page, "Скопировать текст страницы").click();
    await expect(page.locator("body")).toHaveAttribute(
      "data-copied",
      /\n\n01\..*\n\n02\..*кабинете 214.*\n\nКлиника «Северная» 2\/2$/s,
    );
    await expect(page.getByText("Скопировано", { exact: true })).toBeVisible();
    if (width > 900) {
      await tab(page, "Распознанный текст").press("ArrowRight");
      await expect(tab(page, "Рядом")).toBeFocused();
      await expect(mark).toBeInViewport();
      await expect(transcript.locator("mark")).toBeInViewport();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(tab(page, "Распознанный текст")).toHaveAttribute("aria-selected", "true");
      await expect(transcript.locator("mark")).toBeInViewport();
      await page.setViewportSize({ width, height: 844 });
      await expect(tab(page, "Рядом")).toHaveAttribute("aria-selected", "true");
      await tab(page, "Распознанный текст").click();
    } else {
      await expect(tab(page, "Рядом")).toHaveCount(0);
    }
    await button(page, "Предыдущая страница").click();
    await expect(tab(page, "Текст PDF")).toHaveAttribute("aria-selected", "true");
    await expect(transcript).toContainText("Лаборатория");
    await expect(transcript.locator("mark")).toHaveCount(0);
    await button(page, "К цитате").click();
    await expect(transcript.locator("mark")).toBeInViewport();
    await tab(page, "Оригинал").click();
    await expect(mark).toBeInViewport();
    await expect(button(page, "Вернуться к ответу")).toBeInViewport();
    await button(page, "Вернуться к ответу").click();
    await expect(card).toBeFocused();
    await expect(field).toHaveValue("Часы работы");
    await expect.poll(async () => Math.abs((await card.boundingBox())!.y - y)).toBeLessThan(4);
  });
}

test("Недоступность OCR и буфера обмена не скрывает оригинал", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw Error("denied");
        },
      },
    }),
  );
  await page.route("**/ocr?page=2", (r) => r.fulfill({ status: 404 }), { times: 1 });
  await open(page);
  await expect(page.locator(".pdf-sheet canvas")).toBeVisible();
  await button(page, "Повторить загрузку OCR").click();
  await expect(page.locator(".ocr-layer mark").first()).toBeVisible();
  await tab(page, "Распознанный текст").click();
  await button(page, "Скопировать текст страницы").click();
  await expect(page.getByText("Выделите и скопируйте текст вручную")).toBeVisible();
  await expect(page.locator(".transcript mark")).toContainText("214");
});
