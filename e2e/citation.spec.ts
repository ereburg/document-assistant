import path from "node:path";
import { expect, test } from "@playwright/test";

test("upload a document, ask a question, and see a citation", { tag: "@live" }, async ({ page }, info) => {
  test.skip(process.env.LIVE_E2E !== "1", "Запуск с моделью требует LIVE_E2E=1");
  test.skip(!process.env.DATABASE_URL, "Нужны PostgreSQL и DATABASE_URL");
  test.skip(
    process.env.EMBEDDING_PROVIDER === "local" || !process.env.EMBEDDING_API_KEY,
    "Цитата в этом сценарии проверяется на семантических эмбеддингах",
  );

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/documents");
  for (const filename of [
    "tarify-severnaya.pdf",
    "pamyatka-severnaya.docx",
    "pravila-kliniki-severnaya.md",
  ]) {
    await page.locator("input[type=file]").setInputFiles(path.join(process.cwd(), "eval/docs", filename));
    const file = page.getByRole("listitem").filter({ hasText: filename }).filter({ hasNotText: "Демо" });
    await expect(file.getByText("Готов", { exact: true })).toBeVisible({ timeout: 60_000 });
  }
  await page.screenshot({ path: info.outputPath("files.png") });

  await page.goto("/chat");
  await page
    .getByRole("textbox", { name: "Вопрос по документам" })
    .fill("До которого часа открыта запись к врачу?");
  await page.getByRole("button", { name: "Спросить" }).click();
  const citation = page.getByRole("button", { name: /Источник \[1\]/ }).first();
  await expect(citation).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "История диалогов" })).toBeEnabled({ timeout: 60000 });
  await citation.click();
  await expect(page.locator("blockquote, .pdf-text")).toContainText("20:00");
  await page.screenshot({ path: info.outputPath("answer.png") });
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Расходы" }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.screenshot({ path: info.outputPath("usage.png") });
});
