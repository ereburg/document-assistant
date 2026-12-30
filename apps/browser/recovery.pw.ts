import { startDownload } from "./download-test";
import { expect, test, type Page } from "@playwright/test";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { once } from "node:events";
import { createHash } from "node:crypto";

const ready = "Доступно офлайн";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const versions = (page: Page) =>
  page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith("context-poc:")));
const root = resolve(".cache/browser");
const mime: Record<string, string> = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
};

// A separate origin lets us simulate a partial deployment without modifying the build.
async function fixture() {
  const state = {
    broken: false,
    next: false,
    quota: false,
    requests: [] as string[],
    holdPdf: undefined as Promise<void> | undefined,
    pause: undefined as Promise<void> | undefined,
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/observer.html") {
      res.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>Observer</title>");
      return;
    }
    const path = url.pathname.slice("/demo/".length) || "index.html";
    const file = resolve(root, path);
    if (!url.pathname.startsWith("/demo/") || !file.startsWith(root + sep)) {
      res.writeHead(404).end();
      return;
    }
    try {
      state.requests.push(path);
      if (path === "pdf/build/pdf.worker.min.mjs") await state.holdPdf;
      const contents = await readFile(file);
      res.setHeader("Content-Type", mime[extname(path)] ?? "application/octet-stream");
      res.setHeader("Cache-Control", "no-store");
      if (path === "ocr/rus.traineddata.gz" && state.pause) {
        res.write(contents.subarray(0, 256000));
        await state.pause;
        res.end(contents.subarray(256000));
      } else if (path === "ocr/rus.traineddata.gz" && state.broken) res.end("truncated");
      else if (path === "sw.js" && state.quota) {
        res.end(
          contents.toString() +
            `
          const put = Cache.prototype.put;
          Cache.prototype.put = function(request,response) {
            if(String(request).endsWith("rus.traineddata.gz")) throw new DOMException("quota","QuotaExceededError");
            return put.call(this,request,response);
          };`,
        );
      } else if (path === "sw.js" && state.next) {
        // A changed language pack cannot be taken from the old cache.
        const replacement = await readFile(resolve(root, "ocr/rus.traineddata.gz"));
        const hash = createHash("sha256").update(replacement).update(Buffer.alloc(1)).digest("hex");
        res.end(
          contents
            .toString()
            .replace(/const version="[a-f0-9]+"/, 'const version="aaaaaaaaaaaaaaaa"')
            .replace(/"ocr\/rus.traineddata.gz":\[[^\]]+\]/, '"ocr/rus.traineddata.gz":["' + hash + '"]'),
        );
      } else if (path === "ocr/rus.traineddata.gz" && state.next)
        res.end(Buffer.concat([contents, Buffer.alloc(1)]));
      else res.end(contents);
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (typeof address !== "object" || !address) throw Error();
  return {
    state,
    url: "http://127.0.0.1:" + address.port + "/demo/",
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

test("обрыв установки, повтор и восстановление обоих языков", async ({ page, context }) => {
  const app = await fixture();
  try {
    app.state.broken = true;
    await page.setViewportSize({ width: 420, height: 746 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(app.url);
    const dialog = page.getByRole("dialog");
    await button(page, "Офлайн-режим").click();
    await expect(dialog).toHaveCSS("border-bottom-width", "0px");
    await expect(dialog.locator(".prepare")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(dialog.locator(".prepare")).toHaveCSS("border-bottom-left-radius", "0px");
    await page.getByRole("button", { name: /^Скачать ·/ }).click();
    const error = dialog.getByRole("alert");
    await expect(error).toHaveText("Не удалось сохранить ресурсы");
    const danger = "rgb(255, 151, 146)";
    await expect(error).toHaveCSS("color", danger);
    await expect(dialog.locator(".prepare > div:first-child > svg")).toHaveCSS("color", danger);
    await expect(page.locator("header .status")).toHaveCSS("color", danger);
    expect(await versions(page)).toEqual([]);
    app.state.broken = false;
    await button(page, "Повторить загрузку").click();
    await expect(button(page, ready)).toBeVisible();
    await expect(button(page, ready)).toHaveAttribute("data-tone", "success");
    expect(await versions(page)).toHaveLength(1);
    await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]);
      await cache.delete("./ocr/eng.traineddata.gz");
      await cache.put("./ocr/rus.traineddata.gz", new Response("bad"));
    });
    await context.setOffline(true);
    await page.reload();
    await button(page, "Нет кеша").click();
    await expect(page.getByText(/Восстановите языки · русский, английский/)).toBeVisible();
    await expect(page.getByText("Оба языка и движок проверены", { exact: false })).toHaveCount(0);
    await context.setOffline(false);
    await expect(button(page, ready)).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await expect(button(page, ready)).toBeVisible();
    expect(
      await page.evaluate(async () => {
        const manifest = await (await fetch("./app.webmanifest")).json();
        return [manifest.start_url, manifest.display, manifest.icons.length];
      }),
    ).toEqual(["./", "standalone", 2]);
  } finally {
    app.close();
  }
});

test("неудачное обновление сохраняет старый кеш, успешное ждёт закрытия вкладок и сохраняет цитаты", async ({
  page,
  context,
}) => {
  const app = await fixture();
  try {
    await page.goto(app.url);
    await startDownload(page);
    await expect(button(page, ready)).toBeVisible();
    await button(page, "Открыть пример").click();
    await expect(page.locator(".answer")).toContainText("214");
    const old = await versions(page);
    await page.evaluate(async () => {
      await caches.open("other-app");
    });
    app.state.requests.length = 0;
    app.state.next = true;
    app.state.broken = true;
    const update = () =>
      page.evaluate(async () => {
        await (await navigator.serviceWorker.ready).update();
      });
    await button(page, ready).click();
    await update();
    await expect(page.getByText(/Обновление не загрузилось/)).toBeVisible();
    expect(await versions(page)).toEqual(old);
    app.state.broken = false;
    await update();
    await expect(page.getByText(/Обновление готово/)).toBeVisible();
    expect(await versions(page)).toHaveLength(2);
    // Observe activation outside /demo/. A new controlled tab can keep the old worker alive.
    const next = await context.newPage();
    await next.goto(new URL("/observer.html", app.url).href);
    expect(await next.evaluate(() => navigator.serviceWorker.controller === null)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(button(page, "Цитата 1")).toBeVisible();
    await page.close();
    await expect
      .poll(() =>
        next.evaluate(async (url) => {
          const registration = await navigator.serviceWorker.getRegistration(url);
          return !registration?.waiting && registration?.active?.state === "activated";
        }, app.url),
      )
      .toBe(true);
    await expect.poll(() => versions(next)).toEqual(["context-poc:" + app.url + ":aaaaaaaaaaaaaaaa"]);
    await next.goto(app.url);
    await expect(button(next, ready)).toBeVisible();
    await expect.poll(() => versions(next)).toEqual(["context-poc:" + app.url + ":aaaaaaaaaaaaaaaa"]);
    expect(await next.evaluate(() => caches.has("other-app"))).toBe(true);
    await button(next, "Цитата 1").click();
    await expect(next.locator(".ocr-layer mark").filter({ hasText: "214" })).toBeVisible();
  } finally {
    app.close();
  }
});
test("после очистки кеша приложение восстанавливает оболочку и библиотеку", async ({ page, context }) => {
  await page.goto("/");
  await startDownload(page);
  await expect(button(page, ready)).toBeVisible();
  await button(page, "Открыть пример").click();
  await expect(page.locator(".answer")).toContainText("214");
  const [name] = await versions(page);
  await page.evaluate((key) => caches.delete(key), name);
  await page.reload();
  await button(page, "Нет кеша").click();
  await button(page, "Повторить загрузку").click();
  await expect(button(page, ready)).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await button(page, "Цитата 1").click();
  await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" })).toBeVisible();
});

test("первый запуск показывает объём, время и ход загрузки до готовности", async ({ page }) => {
  const app = await fixture();
  const gate = Promise.withResolvers<void>();
  app.state.pause = gate.promise;
  try {
    await page.goto(app.url);
    await button(page, "Офлайн-режим").click();
    await expect(page.getByRole("dialog")).toContainText("16 МБ");
    await button(page, "Позже").click();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(() => versions(page)).toEqual([]);
    await startDownload(page);
    const notice = page.getByRole("dialog", { name: "Подготовка к работе без сети" });
    const progress = notice.getByRole("progressbar");
    await expect(notice).toContainText("распознавания сканов");
    await expect(notice).toContainText(/МБ из \d+.*МБ/);
    await expect(notice).toContainText("Ещё");
    await expect(progress).toHaveAttribute("aria-valuenow", /^[1-9]\d?$/);
    await expect
      .poll(async () =>
        progress.evaluate((el) => {
          const fill = el.firstElementChild!.getBoundingClientRect().width;
          return Math.round((100 * fill) / el.getBoundingClientRect().width);
        }),
      )
      .toBe(Number(await progress.getAttribute("aria-valuenow")));
    for (const [width, height] of [
      [1440, 900],
      [1360, 844],
      [768, 820],
      [390, 844],
      [320, 640],
    ]) {
      await page.setViewportSize({ width, height });
      for (const theme of ["light", "dark"]) {
        await expect(progress).toBeInViewport();
        await expect
          .poll(async () => {
            const box = await notice.boundingBox();
            return box && Math.round(box.y + box.height / (width <= 900 ? 1 : 2));
          })
          .toEqual(width <= 900 ? height : height / 2);
        expect(await notice.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
        expect(await page.locator("main section").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
          true,
        );
        await page.screenshot({
          path: ".cache/screens/" + width + "download-" + theme + ".png",
          animations: "disabled",
        });
        await button(page, "Свернуть уведомление").click();
        await button(page, "Сменить тему").click();
        await page.locator(".status").click();
      }
    }
    await button(page, "Свернуть уведомление").click();
    await expect(notice).toBeHidden();
    const status = page.getByRole("button", { name: /Загрузка · \d+%/ });
    await expect(status).toBeFocused();
    await status.press("Enter");
    await expect(progress).toBeVisible();
    gate.resolve();
    await expect(button(page, ready)).toBeVisible();
    await expect(notice).toBeHidden();
  } finally {
    gate.resolve();
    app.close();
  }
});

test("цитата открывается до PDF.js и OCR, кеш содержит только выбранное ядро", async ({ page, context }) => {
  const app = await fixture();
  const gate = Promise.withResolvers<void>();
  app.state.holdPdf = gate.promise;
  try {
    await page.goto(app.url);
    await button(page, "Открыть пример").click();
    await button(page, "Цитата 1").click();
    await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" })).toBeInViewport();
    await expect(page.locator(".paper img")).toBeVisible();
    expect(app.state.requests.some((path) => path === "sw.js" || path.startsWith("ocr/"))).toBe(false);
    await button(page, "Вернуться к ответу").click();
    await startDownload(page);
    await expect.poll(() => app.state.requests).toContain("pdf/build/pdf.worker.min.mjs");
    expect(app.state.requests.some((path) => path.startsWith("ocr/"))).toBe(false);
    expect(
      await page.evaluate(() =>
        performance.getEntriesByType("resource").some((r) => r.name.includes("assets/pdf-")),
      ),
    ).toBe(false);
    gate.resolve();
    await expect(button(page, ready)).toBeVisible();
    const cores = app.state.requests.filter((path) => path.startsWith("ocr/tesseract-core"));
    expect(cores).toHaveLength(1);
    expect(app.state.requests.filter((name) => name.endsWith(".bcmap"))).toEqual([]);
    expect(app.state.requests).toContain("pdf/cmaps.bin");
    const cached = await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]);
      const keys = await cache.keys();
      return keys.map((r) => r.url).filter((url) => url.includes("ocr/tesseract-core"));
    });
    expect(cached).toEqual([app.url + cores[0]]);
    await context.setOffline(true);
    const names = (await readdir(resolve(root, "pdf/cmaps")))
      .filter((name) => name.endsWith(".bcmap"))
      .sort();
    for (const name of [names[0], names[Math.floor(names.length / 2)], names.at(-1)!]) {
      const path = "pdf/cmaps/" + name;
      const expected = createHash("sha256")
        .update(await readFile(resolve(root, path)))
        .digest("hex");
      expect(
        await page.evaluate(async (path) => {
          const bytes = await (await fetch(path)).arrayBuffer();
          return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (n) =>
            n.toString(16).padStart(2, "0"),
          ).join("");
        }, path),
      ).toBe(expected);
    }
    await button(page, "Цитата 1").click();
    await button(page, "Предыдущая страница").click();
    await expect(page.locator(".pdf-text:not(.ocr-layer)")).toBeVisible();
  } finally {
    gate.resolve();
    app.close();
  }
});

test("нехватка места в кеше не блокирует пример и повтор установки", async ({ page }) => {
  const app = await fixture();
  try {
    app.state.quota = true;
    await page.goto(app.url);
    await startDownload(page);
    await expect(page.getByRole("dialog")).toContainText("Недостаточно места для офлайн-режима");
    await button(page, "Закрыть").click();
    expect(await versions(page)).toEqual([]);
    await button(page, "Открыть пример").click();
    await button(page, "Цитата 1").click();
    await expect(page.locator(".ocr-layer mark").first()).toBeVisible();
    await button(page, "Вернуться к ответу").click();
    app.state.quota = false;
    await button(page, "Нет кеша").click();
    await button(page, "Повторить загрузку").click();
    await expect(button(page, ready)).toBeVisible();
    await page.reload();
    await expect(button(page, "Цитата 1")).toBeVisible();
  } finally {
    app.close();
  }
});
