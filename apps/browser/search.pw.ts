import { test, expect } from "@playwright/test";
test("уточнение, отказ и источники обзора после перезагрузки офлайн", async ({ page, context }) => {
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const ask = async (question: string, answer: string) => {
    await page.getByLabel("Вопрос по PDF").fill(question);
    await page.keyboard.press("Enter");
    await expect(page.locator(".answer").last()).toContainText(answer);
  };
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Готово к работе без сети" })).toBeVisible();
  await context.setOffline(true);
  await click("Открыть пример");
  await click("Вернуться к ответу");
  await click("Новый диалог");
  await ask("Сколько стоит первичный приём терапевта?", "2 400");
  await ask("А повторный?", "1 900");
  await ask("А телефон?", "Совпадений не найдено");
  await ask("Обзор документов", "2 400");
  await page.reload();
  await click("Цитата 2");
  await expect(page.locator(".markdown mark")).toContainText("2 400");
});
