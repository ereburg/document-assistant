import { expect, test, type Page } from "@playwright/test";

const same = "Когда получать результаты?";
const changed = "Лаборатория";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function legacyHistory(page: Page) {
  await page.goto("/resources.json");
  await page.evaluate(async (question) => {
    const file = new File(["%PDF-1.7"], "Памятка.pdf", { type: "application/pdf" });
    const doc = { id: "file", file, pages: [{ text: "Приём до 20:00." }] };
    const chats = ["first", "second"].map((id, index) => ({
      id,
      updated: Date.UTC(2026, 1, 1, 12, index),
      turns: [{ question }, { question: "Уточнение " + (index + 1) }],
    }));
    await new Promise<void>((resolve, reject) => {
      const db = indexedDB.open("context-browser-poc", 1);
      db.onupgradeneeded = () => db.result.createObjectStore("documents");
      db.onerror = () => reject(db.error);
      db.onsuccess = () => {
        const tx = db.result.transaction("documents", "readwrite");
        tx.objectStore("documents").put({ documents: [doc], chats, revision: 1 }, "current");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        db.result.close();
      };
    });
  }, same);
  await page.goto("/");
}

for (const width of [320, 1280]) {
  test("История Web · одинаковые названия, повтор и перезагрузка " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light", reducedMotion: "reduce" });
    await legacyHistory(page);
    const open = async () => {
      if (width === 320) await button(page, "Меню").click();
    };
    await open();
    const actions = button(page, "Действия с диалогом «" + same + "»");
    await expect(actions).toHaveCount(2);
    await actions.last().click();
    await page.getByRole("menuitem", { name: "Переименовать диалог" }).click();
    const input = page.getByLabel("Название диалога");
    await input.fill("   ");
    await input.press("Enter");
    await expect(input).toHaveAccessibleDescription("Введите название диалога");
    await input.fill(changed);
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === "chats") {
          IDBObjectStore.prototype.put = put;
          throw new DOMException("quota", "QuotaExceededError");
        }
        return put.call(this, value, key);
      };
    });
    await button(page, "Сохранить").click();
    await expect(input).toHaveValue(changed);
    await button(page, "Повторить").click();
    await expect(actions).toHaveCount(1);
    await actions.click();
    await page.getByRole("menuitem", { name: "Удалить диалог" }).click();
    await expect(button(page, "Отмена")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(actions).toBeFocused();
    await page.reload();
    await open();
    await expect(button(page, same)).toHaveCount(1);
    const search = page.getByRole("searchbox", { name: "Поиск по названию" });
    await search.fill("лаБора");
    await expect(button(page, same)).toHaveCount(0);
    await button(page, changed).click();
    await expect(page.getByText("Уточнение 2", { exact: true })).toBeVisible();
    if (width === 320) await open();
    else await search.clear();
    await actions.click();
    await page.getByRole("menuitem", { name: "Удалить диалог" }).click();
    await button(page, "Удалить").click();
    await expect(actions).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Уточнение 2", { exact: true })).toBeVisible();
    await open();
    await expect(button(page, changed)).toHaveCount(1);
    await expect(actions).toHaveCount(0);
  });
}
