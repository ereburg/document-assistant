import path from "node:path";
import { expect, test } from "@playwright/test";

test("upload a document, ask a question, and see a citation", async ({ page }) => {
  test.skip(!process.env.DATABASE_URL, "Нужны PostgreSQL и DATABASE_URL");
  test.skip(
    process.env.EMBEDDING_PROVIDER === "local" || !process.env.EMBEDDING_API_KEY,
    "Цитата в этом сценарии проверяется на семантических эмбеддингах",
  );

  await page.goto("/documents");
  await page.locator("input[type=file]").setInputFiles(path.join(process.cwd(), "eval/docs/pravila-kliniki-severnaya.md"));
  await expect(page.getByText("pravila-kliniki-severnaya.md")).toBeVisible();
  await expect(page.getByText("готов")).toBeVisible({ timeout: 60_000 });

  await page.goto("/chat");
  await page.getByPlaceholder("Вопрос по документам").fill("До которого часа открыта запись к врачу?");
  await page.getByRole("button", { name: "Спросить" }).click();
  await expect(page.getByRole("button", { name: "[1]" })).toBeVisible({ timeout: 60_000 });
});
