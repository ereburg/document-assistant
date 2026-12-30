import { expect, test } from "@playwright/test";
import { textPdf } from "../src/server/ingest/text-document";
import { loginAsDemo } from "./login";

test("Два диалога · повтор импорта, замена PDF и сохранение исходного ответа", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("da-llm-provider", "demo"));
  await loginAsDemo(page);
  const api = page.request;
  const question = "Где получить результаты анализов?";
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const field = page.getByRole("textbox", { name: "Вопрос по документам" });
  const history = button(question);
  const pdf = (name: string, room: number) => ({
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from(textPdf("Результаты анализов выдают в кабинете " + room + " на втором этаже.")),
  });
  const first = pdf("Памятка.pdf", 214);
  const second = pdf("Справка.pdf", 517);
  const ids: string[] = [];
  await page.route("**/api/documents", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    ids.push((await response.json()).id);
    if (ids.length === 2) return route.abort("connectionreset");
    return route.fulfill({ response });
  });
  const uploads = page.locator('input[type="file"]').first();
  await uploads.setInputFiles([first, second]);
  await page.getByRole("button", { name: /Повторить загрузку Справка/ }).click();
  await expect(page).toHaveURL(/documents$/);
  expect(ids).toHaveLength(3);
  expect(ids[2]).toBe(ids[1]);
  async function ready() {
    await expect
      .poll(
        async () => {
          const rows = (await (await api.get("/api/documents")).json()).documents;
          return rows.filter((d: { demo: boolean; status: string }) => !d.demo && d.status === "ready")
            .length;
        },
        { timeout: 25000 },
      )
      .toBe(2);
  }
  await ready();
  const ask = async (name: string, room: string) => {
    await button("Новый диалог").click();
    await page.getByRole("button", { name: /Мои документы · Выбрать документы/ }).click();
    await page.getByRole("checkbox", { name }).check();
    await button("Применить").click();
    await field.fill(question);
    await field.press("Enter");
    await expect(page.locator(".answer").last()).toContainText(room);
    await expect(button("Новый диалог")).toBeEnabled();
  };
  await ask(first.name, "214");
  await expect(history).toHaveCount(1);
  await page.locator(".quote-card").first().click();
  await page.getByRole("tab", { name: "Текст PDF" }).click();
  await expect(page.locator(".transcript mark")).toContainText("214");
  await button("Вернуться к ответу").click();
  await ask(second.name, "517");
  await expect(history).toHaveCount(2);
  await field.fill("Черновик второго диалога");
  await page.getByRole("link", { name: "Документы", exact: true }).click();
  const actions = page.getByRole("button", { name: /Действия с файлом «Памятка/ });
  await actions.click();
  await page.getByRole("menuitem", { name: "Удалить" }).click();
  const dialog = page.getByRole("dialog", { name: "Удалить документ?" });
  await expect(dialog).toContainText("Ответы в чатах сохранятся");
  await dialog.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(actions).toHaveCount(0);
  await uploads.setInputFiles(pdf(first.name, 999));
  await expect(actions).toBeVisible();
  await ready();
  expect(ids[3]).toBeTruthy();
  expect(ids[3]).not.toBe(ids[0]);
  await history.last().click();
  await expect(page.locator(".answer").last()).toContainText("214");
  await expect(page.getByText("Источник [1] больше недоступен")).toBeVisible();
  await expect(page.locator(".quote-card")).toHaveCount(0);
  await page.getByRole("button", { name: /Выбрать документы/ }).click();
  await expect(button("Применить")).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: first.name })).not.toBeChecked();
  await page.keyboard.press("Escape");
  await history.first().click();
  await expect(field).toHaveValue("Черновик второго диалога");
  await expect(page.locator(".answer").last()).toContainText("517");
});
