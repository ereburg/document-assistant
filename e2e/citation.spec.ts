import { expect, test } from "@playwright/test";
import { loginAsDemo } from "./login";
test("search the library and verify the demo answer against its citation", async ({ page }) => {
  await loginAsDemo(page);
  await page.goto("/documents");
  const search = page.getByRole("searchbox").first();
  await search.fill("pravila");
  await expect(page.getByText("pravila-kliniki-severnaya.md").first()).toBeVisible();
  await page.goto("/chat");
  await page.getByRole("combobox", { name: "Провайдер" }).click();
  await page.getByRole("option", { name: "Демо" }).click();
  await page.getByRole("textbox").fill("До которого часа открыта запись?");
  await page.getByRole("textbox").press("Enter");
  await page
    .getByRole("button", { name: /Источник/ })
    .first()
    .click();
  await expect(page.locator("blockquote,.pdf-text").first()).toBeVisible();
});

test("keyboard provider selection survives reload and Escape returns focus", async ({ page }) => {
  await loginAsDemo(page);
  const provider = page.getByRole("combobox", { name: "Провайдер" });
  await expect(provider).toContainText("Авто");
  await provider.press("Enter");
  const demo = page.getByRole("option", { name: "Демо" });
  await expect(demo).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(provider).toBeFocused();
  await provider.press("Enter");
  await demo.press("Enter");
  await expect(provider).toContainText("Демо");
  await page.reload();
  await expect(provider).toContainText("Демо");
});

test("a failed save leaves the answer readable and offers recovery", async ({ page }) => {
  await loginAsDemo(page);
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      contentType: "text/event-stream",
      body:
        [
          { type: "start", messageId: "answer" },
          { type: "text-start", id: "a" },
          { type: "text-delta", id: "a", delta: "Сохраните этот ответ" },
          { type: "text-end", id: "a" },
          {
            type: "error",
            errorText: JSON.stringify({
              error: { code: "chat_save_failed", message: "Сохранение прервано. Скопируйте ответ." },
            }),
          },
        ]
          .map((c) => "data: " + JSON.stringify(c) + "\n\n")
          .join("") + "data: [DONE]\n\n",
    }),
  );
  await page.getByRole("button", { name: "Где получить результаты анализов?" }).click();
  await expect(
    page.getByText("Сохранение прервано. Скопируйте ответ.", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText("Ответ не сохранён", { exact: true })).toBeVisible();
  await expect(page.getByText("Сохраните этот ответ", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Восстановить сохранённый диалог" })).toBeVisible();
});
