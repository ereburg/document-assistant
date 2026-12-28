import { expect, test, type Page } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { once } from "node:events";

const ready = "Готово к работе без сети";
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
};

// A separate origin lets us simulate a partial deployment without modifying the build.
async function fixture() {
  const state = { broken: false, next: false };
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
      const contents = await readFile(file);
      res.setHeader("Content-Type", mime[extname(path)] ?? "application/octet-stream");
      res.setHeader("Cache-Control", "no-store");
      if (path === "ocr/rus.traineddata.gz" && state.broken) res.end("truncated");
      else if (path === "sw.js" && state.next)
        res.end(contents.toString().replace(/const version="[a-f0-9]+"/, 'const version="aaaaaaaaaaaaaaaa"'));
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
    await page.goto(app.url);
    await button(page, "Не удалось сохранить ресурсы").click();
    expect(await versions(page)).toEqual([]);
    app.state.broken = false;
    await button(page, "Повторить загрузку").click();
    await expect(button(page, ready)).toBeVisible();
    expect(await versions(page)).toHaveLength(1);
    await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]);
      await cache.delete("./ocr/eng.traineddata.gz");
      await cache.put("./ocr/rus.traineddata.gz", new Response("bad"));
    });
    await context.setOffline(true);
    await page.reload();
    await button(page, "Офлайн-ресурсы неполны").click();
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
    await expect(button(page, ready)).toBeVisible();
    await button(page, "Открыть пример").click();
    await button(page, "Вернуться к ответу").click();
    const old = await versions(page);
    await page.evaluate(async () => {
      await caches.open("other-app");
    });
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
  await expect(button(page, ready)).toBeVisible();
  await button(page, "Открыть пример").click();
  await button(page, "Вернуться к ответу").click();
  const [name] = await versions(page);
  await page.evaluate((key) => caches.delete(key), name);
  await page.reload();
  await button(page, "Офлайн-ресурсы неполны").click();
  await button(page, "Повторить загрузку").click();
  await expect(button(page, ready)).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await button(page, "Цитата 1").click();
  await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" })).toBeVisible();
});
