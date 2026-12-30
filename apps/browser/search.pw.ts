import { startDownload } from "./download-test";
import { test, expect } from "@playwright/test";
test("уточнение, отказ и источники обзора после перезагрузки офлайн", async ({ page, context }) => {
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const ask = async (question: string, answer: string) => {
    await page.getByLabel("Вопрос по PDF").fill(question);
    await page.keyboard.press("Enter");
    await expect(page.locator(".answer").last()).toContainText(answer);
  };
  await page.goto("/");
  await startDownload(page);
  await expect(page.getByRole("button", { name: "Доступно офлайн" })).toBeVisible();
  await context.setOffline(true);
  await click("Открыть пример");
  await expect(page.locator(".answer")).toContainText("214");
  await click("Новый диалог");
  await ask("Сколько стоит первичный приём терапевта?", "2 400");
  await ask("А повторный?", "1 900");
  await ask("А телефон?", "Совпадений не найдено");
  await ask("Обзор документов", "2 400");
  await page.reload();
  await click("Цитата 2");
  await expect(page.locator(".markdown mark")).toContainText("2 400");
});

for (const width of [390, 1360]) {
  test("пять примеров без сети · " + width, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 844 });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const picker = page.getByRole("dialog", { name: "Примеры вопросов" });
    const choose = async (title: string) => {
      await button("Другие примеры").click();
      await picker.getByRole("button", { name: new RegExp(title) }).click();
      await expect(picker).toBeHidden();
    };
    const show = async (i: number, text: string) => {
      const cite = button("Цитата " + i);
      await cite.click();
      await expect(page.locator("article mark").filter({ hasText: text }).first()).toBeInViewport();
      // The visible highlight can be correct even if padding clips the page edges.
      await expect
        .poll(() =>
          page.locator(".paper").evaluate((node) => {
            const bounds = node.getBoundingClientRect();
            const media = node.querySelector("canvas, img")!.getBoundingClientRect();
            return Math.max(
              ...(["left", "top", "right", "bottom"] as const).map((edge) =>
                Math.abs(bounds[edge] - media[edge]),
              ),
            );
          }),
        )
        .toBeLessThan(2);
      if (i === 1 && text === "480")
        await page.screenshot({ path: ".cache/screens/" + width + "receipt.png", animations: "disabled" });
      await button("Вернуться к ответу").click();
      await expect(cite).toBeFocused();
    };
    await page.goto("/");
    await startDownload(page);
    await expect(button("Доступно офлайн")).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await button("Открыть пример").click();
    await expect(page.locator(".answer")).toContainText("214");
    await button("Другие примеры").click();
    await expect(picker.getByRole("button")).toHaveCount(7);
    for (const theme of ["light", "dark"]) {
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: ".cache/screens/" + width + "examples-" + theme + ".png",
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await expect(button("Другие примеры")).toBeFocused();
      await button("Сменить тему").click();
      await button("Другие примеры").click();
    }
    await button("Закрыть примеры").click();
    await choose("Сумма в квитанции");
    await expect(page.locator(".answer")).toContainText("3 480 ₽");
    await expect(page.getByLabel("Область поиска")).toHaveValue("receipt");
    await expect(page.locator(".source-thumb canvas")).toBeVisible();
    await show(1, "480");
    await choose("Срок договора");
    await expect(page.locator(".answer")).toContainText("15 октября 2027");
    await show(1, "октября");
    await choose("Если ответа нет");
    await expect(page.locator(".answer")).toContainText("Совпадений не найдено");
    await expect(page.locator(".cite")).toHaveCount(0);
    await choose("Текст на скане");
    await expect(page.locator(".answer")).toContainText("214");
    await show(1, "214");
    await choose("Три документа");
    await expect(page.locator(".source-compact .kui-index")).toHaveText(["1", "2", "3"]);
    await expect(page.locator(".source-toggle, .source-thumb")).toHaveCount(0);
    // Each number should share its line with text, even on a narrow phone.
    await page.evaluate(() => document.fonts.ready);
    for (const cite of await page.locator(".cite").all()) {
      expect(
        await cite.evaluate(
          (el) => el.getBoundingClientRect().left - el.parentElement!.getBoundingClientRect().left,
        ),
      ).toBeGreaterThan(10);
    }
    await expect(page.locator(".quote")).toHaveCount(3);
    await page.reload();
    await expect(page.locator(".quote strong")).toHaveText([
      "Квитанция.pdf",
      "Договор аренды.pdf",
      "Памятка пациента.pdf",
    ]);
    await show(1, "480");
    await show(2, "октября");
    await show(3, "214");
    await expect(page.getByLabel("Область поиска").locator("option")).toHaveCount(7);
  });
}

test("обзор примеров изолирован от своих файлов и переносится с резервной копией", async ({
  page,
  context,
}) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await startDownload(page);
  await expect(button("Доступно офлайн")).toBeVisible();
  await context.setOffline(true);
  await page.getByLabel("PDF · до").setInputFiles("eval/demo/receipt.pdf");
  await expect(page.getByLabel("Область поиска").locator("option:checked")).toHaveText("receipt.pdf");
  await button("Примеры вопросов").click();
  await page.getByRole("button", { name: /Три документа/ }).click();
  await expect(page.locator(".quote strong")).toHaveText([
    "Квитанция.pdf",
    "Договор аренды.pdf",
    "Памятка пациента.pdf",
  ]);
  await expect(page.getByLabel("Область поиска").locator("option")).toHaveCount(7);
  await expect(
    page.getByLabel("Область поиска").locator("option").filter({ hasText: "receipt.pdf" }),
  ).toHaveCount(0);
  await button("Хранилище").click();
  const download = page.waitForEvent("download");
  await button("Скачать копию").click();
  const copy = await (await download).path();
  await page.getByLabel("Резервная копия").setInputFiles(copy);
  await button("Заменить").click();
  await expect(page.locator(".quote")).toHaveCount(3);
  await button("Цитата 2").click();
  await expect(page.locator("article mark").filter({ hasText: "октября" })).toBeInViewport();
  await button("Вернуться к ответу").click();
  await button("Свои PDF").click();
  await expect(page.getByLabel("Область поиска").locator("option")).toHaveCount(2);
  await expect(
    page.getByLabel("Область поиска").locator("option").filter({ hasText: "receipt.pdf" }),
  ).toHaveCount(1);
});

test("быстрый вопрос из примера не подставляет совпадение из личного PDF", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await startDownload(page);
  await expect(button("Доступно офлайн")).toBeVisible();
  await page.getByLabel("PDF · до").setInputFiles("eval/demo/receipt.pdf");
  await button("Примеры вопросов").click();
  await page.getByRole("button", { name: /Сумма в квитанции/ }).click();
  await expect(page.locator(".quote strong")).toHaveText("Квитанция.pdf");
  await button("Новый диалог").click();
  await page.locator(".empty").getByRole("button", { name: "Сколько всего к оплате?" }).click();
  await expect(page.locator(".quote strong")).toHaveText("Квитанция.pdf", { timeout: 4000 });
  await expect(page.getByLabel("Область поиска")).toHaveValue("receipt");
});

test("обзор примера сохраняет прежний диалог с другой подборкой цитат", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await startDownload(page);
  await expect(button("Доступно офлайн")).toBeVisible();
  await page.getByLabel("PDF · до").setInputFiles("eval/demo/rental.pdf");
  await button("Примеры вопросов").click();
  await page.getByRole("button", { name: /Сумма в квитанции/ }).click();
  await expect(page.locator(".quote strong")).toHaveText("Квитанция.pdf");
  await page.getByRole("button", { name: /^Документы/ }).click();
  await expect(button("Действия с файлом «rental.pdf»")).toHaveCount(0);
  await button("Свои PDF").click();
  await button("Действия с файлом «rental.pdf»").click();
  await page.getByRole("menuitem", { name: "Спросить по файлу" }).click();
  await expect(page.getByRole("combobox").locator("option:checked")).toHaveText("rental.pdf");
  await page.getByRole("button", { name: /^Документы/ }).click();
  await button("Действия с файлом «rental.pdf»").click();
  await page.getByRole("menuitem", { name: "Удалить" }).click();
  await button("Удалить").click();
  await expect(button("Действия с файлом «rental.pdf»")).toHaveCount(0);
  await button("Примеры").click();
  await button("Новый диалог").click();
  await page.getByLabel("Вопрос по PDF").fill("Обзор документов");
  await page.keyboard.press("Enter");
  await expect(page.locator(".quote strong").first()).toHaveText("Квитанция.pdf");
  const original = await page.locator(".quote").allTextContents();
  await button("Другие примеры").click();
  await page.getByRole("button", { name: /Три документа/ }).click();
  await expect(page.locator(".quote strong").nth(1)).toHaveText("Договор аренды.pdf");
  await page.reload();
  const history = page.locator(".history").getByRole("button").filter({ hasText: "Обзор документов" });
  await expect(history).toHaveCount(2, { timeout: 4000 });
  await history.last().click();
  await expect(page.locator(".quote")).toHaveText(original);
});
