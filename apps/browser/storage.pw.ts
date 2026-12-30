import { startDownload } from "./download-test";
import { test, expect, type Page } from "@playwright/test";
const database = "context-browser-poc";
async function seed(page: Page, legacy: boolean) {
  await page.goto("/resources.json");
  await page.evaluate(
    async ({ database, legacy }) => {
      const file = new File(["%PDF-1.7"], "Перенос.pdf", { type: "application/pdf" });
      const doc = {
        file,
        pages: [
          {
            text: "Запись открыта до 20:00.",
            layer: { width: 100, height: 100, words: [["Запись", 0, 0, 20, 10]] },
          },
        ],
      };
      const chat = {
        id: "old",
        updated: 100,
        turns: [
          {
            question: "Когда открыта запись?",
            source: { id: "first", hit: { page: 1, quote: doc.pages[0].text, score: 2 } },
          },
        ],
      };
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(database, 1);
        request.onupgradeneeded = () => request.result.createObjectStore("documents");
        request.onsuccess = () => {
          const tx = request.result.transaction("documents", "readwrite");
          tx.objectStore("documents").put(
            legacy ? doc : { documents: [{ ...doc, id: "first" }], chats: [chat], revision: 4 },
            "current",
          );
          request.result.close();
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
        };
      });
    },
    { database, legacy },
  );
  await page.goto("/");
}
for (const legacy of [true, false]) {
  test(legacy ? "Перенос одиночного PDF" : "Перенос библиотеки, истории и ссылок из v1", async ({ page }) => {
    await seed(page, legacy);
    await expect(page.getByLabel("Вопрос по PDF")).toBeVisible();
    if (!legacy) await expect(page.locator(".answer")).toContainText("20:00");
    const result = await page.evaluate(async (name) => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => resolve(r.result);
      });
      const tx = db.transaction([...db.objectStoreNames]);
      const records = await Promise.all(
        [...db.objectStoreNames].map(async (key) => {
          const req = tx.objectStore(key).getAll();
          return new Promise<[string, unknown[]]>((resolve) => {
            req.onsuccess = () => resolve([key, req.result]);
          });
        }),
      );
      db.close();
      const rows = Object.fromEntries(records);
      return {
        version: db.version,
        counts: Object.fromEntries(records.map(([k, v]) => [k, v.length])),
        text: await (rows.files?.[0] as File | undefined)?.text(),
      };
    }, database);
    expect(result.version).toBe(3);
    expect(result.counts).toMatchObject({
      documents: 1,
      files: 1,
      pages: 1,
      layers: 1,
      chunks: 1,
      chats: legacy ? 0 : 1,
    });
    expect(result.text).toBe("%PDF-1.7");
    await page.reload();
    await expect(page.getByLabel("Вопрос по PDF")).toBeVisible();
  });
}

function controls(page: Page) {
  return (name: string) => page.getByRole("button", { name, exact: true });
}
test("Офлайн-копия возвращает диалоги, выбранный источник, тему и OCR после полной очистки", async ({
  page,
  context,
}) => {
  const btn = controls(page);
  await page.goto("/");
  await startDownload(page);
  await expect(btn("Доступно офлайн")).toBeVisible();
  await context.setOffline(true);
  await btn("Открыть пример").click();
  await expect(page.locator(".answer")).toContainText("214");
  await btn("Сменить тему").click();
  await btn("Новый диалог").click();
  await page.getByLabel("Область поиска").selectOption("tarify");
  await page.getByLabel("Вопрос по PDF").fill("Терапевт, первичный приём");
  await page.keyboard.press("Enter");
  await expect(page.locator(".answer")).toContainText("2 400");
  await page.reload();
  await expect(page.getByLabel("Область поиска")).toHaveValue("tarify");
  await btn("Где получить результаты анализов?").click();
  await btn("Хранилище").click();
  const download = page.waitForEvent("download", { timeout: 5000 });
  await btn("Скачать копию").click();
  const archive = await (await download).path();
  await btn("Удалить документы и диалоги").click();
  await btn("Удалить").click();
  await expect(page.locator(".intro")).toBeVisible();
  await expect(page.locator(".web")).not.toHaveClass(/dark/);
  await btn("Хранилище").click();
  const picker = page.getByLabel("Резервная копия");
  await picker.setInputFiles(archive);
  await btn("Отмена").click();
  await expect(btn("Скачать копию")).toBeDisabled();
  await picker.setInputFiles(archive);
  await btn("Заменить").click();
  await expect(page.locator(".web")).toHaveClass(/dark/);
  await expect(page.locator(".answer")).toContainText("214");
  await page.reload();
  await page.locator(".quote").click();
  await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" })).toBeInViewport();
  await btn("Вернуться к ответу").click();
  await btn("Хранилище").click();
  await picker.setInputFiles({
    name: "broken.context",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("broken"),
  });
  await expect(page.getByRole("alert")).toContainText("Копия повреждена");
  await page.reload();
  await expect(page.locator(".answer")).toContainText("214");
});
test("Без IndexedDB приложение работает в памяти и разрешает скачать копию", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", {
      get: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await page.goto("/");
  const btn = controls(page);
  await expect(page.getByText(/Временный режим/)).toBeVisible();
  await btn("Скрыть ошибку").click();
  await btn("Открыть пример").click();
  await expect(page.locator(".answer")).toContainText("214");
  await btn("Хранилище").click();
  const download = page.waitForEvent("download", { timeout: 5000 });
  await btn("Скачать копию").click();
  expect((await download).suggestedFilename()).toMatch(/\.context$/);
  await page.reload();
  await expect(page.locator(".intro")).toBeVisible();
});
test("Старая вкладка не может вернуть удалённую библиотеку", async ({ page, context }) => {
  const btn = controls(page);
  await page.goto("/");
  await btn("Открыть пример").click();
  await expect(page.locator(".answer")).toContainText("214");
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.locator(".quote")).toBeVisible();
  await btn("Хранилище").click();
  await btn("Удалить документы и диалоги").click();
  await btn("Удалить").click();
  await expect(page.locator(".intro")).toBeVisible();
  await other.getByLabel("Вопрос по PDF").fill("Запись?");
  await other.keyboard.press("Enter");
  await expect(other.getByRole("alert")).toContainText("другой вкладке");
  await page.reload();
  await expect(page.getByLabel("PDF · до")).toBeEnabled();
  await expect(page.locator(".intro")).toBeVisible();
});
test("При превышении квоты незавершённая запись откатывается", async ({ page }) => {
  await seed(page, false);
  await expect(page.locator(".quote")).toBeVisible();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "settings" && key === "catalog")
        throw new DOMException("quota", "QuotaExceededError");
      return original.call(this, value, key);
    };
  });
  await page.getByLabel("Вопрос по PDF").fill("Запись?");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Недостаточно места");
  await expect(page.getByLabel("Вопрос по PDF")).toHaveValue("Запись?");
  await page.reload();
  await expect(page.locator(".message")).toHaveCount(1);
});

test("Ошибка во время миграции сохраняет исходную запись и версию", async ({ page }) => {
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "chunks") throw new DOMException("quota", "QuotaExceededError");
      return original.call(this, value, key);
    };
  });
  await seed(page, false);
  await expect(page.getByText(/Временный режим/)).toBeVisible();
  const snapshot = await page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => resolve(r.result);
    });
    const tx = db.transaction("documents");
    const get = tx.objectStore("documents").get("current");
    const value = await new Promise<{ revision: number; documents: { file: File }[] }>((resolve) => {
      get.onsuccess = () => resolve(get.result);
    });
    db.close();
    return [db.version, value.revision, await value.documents[0].file.text()];
  }, database);
  expect(snapshot).toEqual([1, 4, "%PDF-1.7"]);
});
test("На телефоне предупреждаем о малом остатке места", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.addInitScript(() => {
    navigator.storage.estimate = async () => ({ quota: 32 * 1024 * 1024, usage: 31 * 1024 * 1024 });
  });
  await page.goto("/");
  await controls(page)("Меню").click();
  await controls(page)("Хранилище").click();
  await expect(page.getByText(/Мало места/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "На этом устройстве" })).toBeInViewport();
  await expect(controls(page)("Восстановить")).toBeEnabled();
  expect(
    await page.locator(".archive").evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBeTruthy();
});

test("Новый вопрос не перезаписывает файлы, фрагменты и OCR", async ({ page }) => {
  await seed(page, false);
  await expect(page.locator(".quote")).toBeVisible();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (!["settings", "chats"].includes(this.name)) throw new Error("Повторная запись " + this.name);
      return original.call(this, value, key);
    };
  });
  await page.getByLabel("Вопрос по PDF").fill("Открыта запись?");
  await page.keyboard.press("Enter");
  await expect(page.locator(".quote")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".quote")).toHaveCount(2);
});

test("обновление v2 сохраняет каталог и оригиналы в формате File", async ({ page }) => {
  await page.goto("/resources.json");
  await page.evaluate(async (database) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database, 2);
      request.onupgradeneeded = () => {
        for (const key of ["documents", "files", "pages", "layers", "chunks", "chats", "settings"])
          request.result.createObjectStore(key);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction([...db.objectStoreNames], "readwrite");
    tx.objectStore("settings").put({ documents: ["current"], chats: [], revision: 5 }, "catalog");
    tx.objectStore("documents").put({ id: "current" }, "current");
    tx.objectStore("files").put(new File(["%PDF-1.7"], "Архив.pdf"), "current");
    tx.objectStore("pages").put(["Встреча в среду."], "current");
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, database);
  await page.goto("/");
  await expect(page.getByRole("combobox").locator("option")).toContainText(["Архив.pdf"]);
  await page.getByLabel("Вопрос по PDF").fill("Встреча?");
  await page.keyboard.press("Enter");
  await expect(page.locator(".answer")).toContainText("среду");
  await page.reload();
  await expect(page.locator(".answer")).toContainText("среду");
});

test("Устаревшая цитата не скрывает скан и не заменяет текст Markdown", async ({ page }) => {
  const btn = controls(page);
  await page.goto("/");
  await btn("Открыть пример").click();
  await expect(page.locator(".answer")).toContainText("214");
  await page.goto("/resources.json");
  // A restored chat may refer to a different revision of the text.
  await page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(["chats", "pages"], "readwrite");
    const store = tx.objectStore("chats");
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result!;
      const chat = cursor.value;
      chat.turns[0].source.hit.quote = "Цитата из предыдущей редакции";
      chat.turns[0].additionalSources = [
        { id: "tarify", hit: { page: 1, quote: "Повтор.", score: 1 } },
        { id: "pravila", hit: { page: 1, quote: "Пропавший текст", score: 1 } },
      ];
      cursor.update(chat);
    };
    tx.objectStore("pages").put(["Начало. Повтор. Повтор. Конец."], "tarify");
    tx.objectStore("pages").put(["Исходный текст."], "pravila");
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, database);
  await page.goto("/");
  await btn("Цитата 1").click();
  await expect(page.locator(".paper img, .paper canvas")).toBeVisible();
  await expect(page.locator(".citation-warning")).toBeVisible();
  await expect(page.locator(".paper mark")).toHaveCount(0);
  await btn("Вернуться к ответу").click();
  await btn("Цитата 2").click();
  await expect(page.locator(".markdown")).toContainText("Начало. Повтор. Повтор. Конец.");
  await expect(page.locator(".markdown mark")).toHaveCount(0);
  await btn("Вернуться к ответу").click();
  await btn("Цитата 3").click();
  await expect(page.locator(".markdown")).toContainText("Исходный текст.");
  await expect(page.locator(".markdown")).not.toContainText("Пропавший текст");
});

test("старый смешанный обзор · одинаковые имена, переходы и сброс примеров", async ({ page }) => {
  const btn = controls(page);
  await page.goto("/");
  await btn("Открыть пример").click();
  await expect(page.locator(".answer")).toContainText("214");
  await page.goto("/resources.json");
  // Recreate a pre-separation overview with the same filename and quote in both spaces.
  await page.evaluate(async (database) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(database);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction([...db.objectStoreNames], "readwrite");
    const settings = tx.objectStore("settings");
    const request = settings.get("catalog");
    request.onsuccess = () => {
      const catalog = request.result;
      catalog.documents.unshift("personal-copy");
      settings.put(catalog, "catalog");
      tx.objectStore("documents").put({ id: "personal-copy" }, "personal-copy");
      for (const key of ["files", "pages", "chunks", "layers"]) {
        const store = tx.objectStore(key);
        const original = store.get("scan");
        original.onsuccess = () => store.put(original.result, "personal-copy");
      }
      const store = tx.objectStore("chats");
      const chat = store.get(catalog.chats[0]);
      chat.onsuccess = () => {
        const item = chat.result;
        delete item.space;
        item.turns[0].additionalSources = [{ ...item.turns[0].source, id: "personal-copy" }];
        store.put(item, item.id);
      };
    };
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, database);
  await page.goto("/");
  await expect(page.locator(".quote strong")).toHaveText([
    "Пример · Памятка пациента.pdf",
    "Памятка пациента.pdf",
  ]);
  await btn("Цитата 1").click();
  await expect(page.locator(".ocr-layer mark").first()).toBeInViewport();
  await expect(page.locator(".filename")).toContainText("Пример");
  await btn("Вернуться к ответу").click();
  await btn("Примеры").click();
  await expect(page.locator(".history button")).toHaveCount(0);
  await page.getByRole("button", { name: /^Документы/ }).click();
  await btn("Сбросить примеры").click();
  await btn("Сбросить").click();
  await expect(page.locator(".legacy-note")).toContainText("остались только совпадения");
  await expect(page.locator(".quote strong")).toHaveText(["Памятка пациента.pdf"]);
  await btn("Цитата 1").click();
  await expect(page.locator(".filename")).not.toContainText("Пример");
  await page.getByRole("tab", { name: "Распознанный текст", exact: true }).click();
  await expect(page.locator(".transcript mark")).toContainText("214");
  await btn("Вернуться к ответу").click();
  await page.reload();
  await expect(page.locator("select option")).toHaveCount(2);
  await expect(page.locator(".quote strong")).toHaveCount(1);
});

test("после сброса примеров и отказа по размеру три своих PDF доступны в копии и новой вкладке офлайн", async ({
  page,
  context,
}) => {
  const btn = controls(page);
  await page.goto("/");
  await startDownload(page);
  await expect(btn("Доступно офлайн")).toBeVisible();
  await context.setOffline(true);
  await btn("Открыть пример").click();
  await expect(page.locator(".answer")).toContainText("214");
  const input = page.getByLabel("PDF · до");
  const filenames = ["receipt.pdf", "rental.pdf", "results.pdf"];
  for (const name of filenames) {
    await input.setInputFiles("eval/demo/" + name);
    await expect(page.getByRole("combobox").locator("option:checked")).toHaveText(name);
  }
  await page.getByLabel("Вопрос по PDF").fill("Где получить результаты анализов?");
  await page.keyboard.press("Enter");
  await expect(page.locator(".quote strong")).toHaveText("results.pdf");
  await btn("Примеры").click();
  await page.getByRole("button", { name: /^Документы/ }).click();
  await btn("Сбросить примеры").click();
  await btn("Сбросить").click();
  await expect(page.locator(".answer")).toContainText("214");
  await input.setInputFiles({
    name: "Лишний.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(15 * 1024 * 1024 + 1),
  });
  await expect(page.getByRole("alert")).toContainText("15 МБ");
  await btn("Хранилище").click();
  const download = page.waitForEvent("download");
  await btn("Скачать копию").click();
  const archive = await (await download).path();
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto("/");
  const click = (name: string) => controls(reopened)(name).click();
  const verify = async () => {
    await expect(reopened.getByRole("combobox").locator("option")).toHaveText([
      "Все документы",
      "Выбрать несколько…",
      ...filenames.slice().reverse(),
    ]);
    await expect(reopened.locator(".quote strong")).toHaveText("results.pdf");
    await click("Цитата 1");
    await expect(reopened.locator(".ocr-layer mark").filter({ hasText: "214" })).toBeVisible();
    await reopened.getByRole("tab", { name: "Распознанный текст", exact: true }).click();
    await expect(reopened.locator(".transcript mark")).toContainText("214");
    await click("Вернуться к ответу");
  };
  await verify();
  await click("Хранилище");
  await reopened.getByLabel("Резервная копия").setInputFiles(archive);
  await click("Заменить");
  await verify();
});
