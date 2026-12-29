// Exercise the packaged files on two loopback origins. No credentials or external host needed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:https";
import { extname } from "node:path";
import { gzipSync } from "node:zlib";
import { chromium, expect } from "@playwright/test";
import { makeScan } from "../e2e/scan.ts";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const pem = execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=127.0.0.1",
    "-keyout",
    "-",
    "-out",
    "-",
  ],
  { stdio: ["ignore", "pipe", "pipe"] },
);
const pin = createHash("sha256")
  .update(new X509Certificate(pem).publicKey.export({ type: "spki", format: "der" }))
  .digest("base64");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const servers = [];

function unpack(name) {
  const root = ".cache/hosting/" + name + "/";
  const files = new Map();
  for (const line of readFileSync(root + "SHA256SUMS", "utf8")
    .trimEnd()
    .split("\n")) {
    const [sum, file] = line.split("  ");
    assert(file.startsWith("site/") && !file.includes(".."));
    const bytes = readFileSync(root + file);
    assert.equal(digest(bytes), sum, file);
    files.set(file.slice(4), bytes);
  }
  const entries = readdirSync(root + "site", { recursive: true, withFileTypes: true });
  assert(entries.every((entry) => entry.isFile() || entry.isDirectory()));
  assert.equal(entries.filter((entry) => entry.isFile()).length, files.size);
  return files;
}

// Only the exact and trailing-star rules used in these two _headers files.
function rules(files) {
  const list = [];
  for (const line of files.get("/_headers").toString().trimEnd().split("\n")) {
    if (line.startsWith("/")) list.push({ pattern: line, fields: {} });
    else {
      const [, key, value] = line.match(/^  ([\w-]+): (.+)$/);
      list.at(-1).fields[key] = value;
    }
  }
  return (path) =>
    Object.assign(
      {},
      ...list
        .filter(({ pattern }) =>
          pattern.endsWith("*") ? path.startsWith(pattern.slice(0, -1)) : pattern === path,
        )
        .map((rule) => rule.fields),
    );
}

async function serve(files) {
  const site = { files };
  const headers = rules(files);
  const server = createServer({ key: pem, cert: pem }, (req, res) => {
    const { pathname, search } = new URL("https://localhost" + req.url);
    if (pathname === "/index.html") return res.writeHead(301, { Location: "/" + search }).end();
    const path = pathname === "/" ? "/index.html" : pathname;
    const ok = path !== "/_headers" && site.files.has(path);
    let bytes = site.files.get(ok ? path : "/404.html");
    const fields = {
      "Content-Type": ok ? (types[extname(path)] ?? "application/octet-stream") : "text/html",
      ...headers(pathname),
    };
    if (/\bgzip\b/.test(req.headers["accept-encoding"]) && /\.(?:html|css|m?js|wasm|json)$/.test(path)) {
      bytes = gzipSync(bytes);
      fields["Content-Encoding"] = "gzip";
      fields.Vary = "Accept-Encoding";
    }
    res.writeHead(ok ? 200 : 404, fields).end(bytes);
  });
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  site.url = "https://127.0.0.1:" + server.address().port + "/";
  return site;
}

async function probe(client, site, paths) {
  const isWeb = site.files.has("/sw.js");
  for (const path of paths) {
    const response = await client.get(site.url + path, { maxRedirects: 0 });
    assert.equal(response.status(), 200, path);
    const h = response.headers();
    assert.equal(h["x-content-type-options"], "nosniff");
    assert.equal(h["referrer-policy"], "no-referrer");
    assert.equal(h["x-frame-options"], isWeb ? "DENY" : "SAMEORIGIN");
    assert(
      h["content-security-policy"].includes(isWeb ? "frame-ancestors 'none'" : "frame-ancestors 'self'"),
    );
    const bytes = site.files.get("/" + (path || "index.html"));
    assert.equal(digest(await response.body()), digest(bytes), path);
    if (!path || ["sw.js", "iframe.html", "resources.json", "app.webmanifest"].includes(path))
      assert.match(h["cache-control"], /no-cache/);
    if (!path || /\.(?:m?js|wasm)$/.test(path)) assert.equal(h["content-encoding"], "gzip");
    if (path.endsWith(".wasm")) assert.equal(h["content-type"], "application/wasm");
    if (path.endsWith(".gz")) {
      assert.equal(h["content-type"], "application/gzip");
      assert.equal(h["content-encoding"], undefined);
      assert.equal(bytes.readUInt16BE(), 0x1f8b);
    }
    if (path.endsWith(".mjs") || path === "sw.js") assert.match(h["content-type"], /^text\/javascript/);
    if (path === "app.webmanifest") assert.equal(h["content-type"], "application/manifest+json");
    if (path.startsWith("assets/")) assert.match(h["cache-control"], /immutable/);
  }
  for (const path of ["_headers", ".env", "api/health", "missing.js"]) {
    assert.equal((await client.get(site.url + path)).status(), 404);
  }
}

// A different HTML hash forces a real fetch, even when the previous cache is reusable.
function alternate(original) {
  const files = new Map(original);
  const index = Buffer.concat([files.get("/index.html"), Buffer.from("\n<!-- rehearsal -->")]);
  const sw = files
    .get("/sw.js")
    .toString()
    .replace(digest(files.get("/index.html")), digest(index))
    .replace(/^const version="[a-f0-9]+"/, 'const version="' + digest(index).slice(0, 16) + '"');
  files.set("/index.html", index);
  files.set("/sw.js", Buffer.from(sw));
  return files;
}

async function rehearse(context, site) {
  const original = site.files;
  const next = alternate(original);
  let page = await context.newPage();
  const scan = await makeScan(page);
  const ready = async (install = false) => {
    await page.goto(site.url);
    if (install) {
      await page.getByRole("button", { name: "Офлайн-режим", exact: true }).click();
      await page.getByRole("button", { name: /^Скачать ·/ }).click();
    }
    await expect(page.getByRole("button", { name: "Доступно офлайн" })).toBeVisible({ timeout: 30000 });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const revision = site.files
      .get("/sw.js")
      .toString()
      .match(/^const version="(\w+)"/)[1];
    await expect
      .poll(() => page.evaluate(() => caches.keys()))
      .toEqual(["context-poc:" + site.url + ":" + revision]);
  };
  await ready(true);
  await context.setOffline(true);
  await page.reload();
  await page
    .getByLabel("PDF · до")
    .setInputFiles({ name: "offline.pdf", mimeType: "application/pdf", buffer: scan });
  await expect(page.getByRole("combobox").locator("option:checked")).toHaveText("offline.pdf", {
    timeout: 60000,
  });
  async function checkScan() {
    await page.getByLabel("Вопрос по PDF").fill("До скольки открыта запись?");
    await page.getByRole("button", { name: "Найти ответ" }).click();
    await page
      .getByRole("button", { name: /offline.pdf Страница 2 из/ })
      .last()
      .click();
    await expect(page.locator(".ocr-layer mark").filter({ hasText: "20:00" })).toBeInViewport({
      timeout: 10000,
    });
    await page.getByRole("button", { name: "Вернуться к ответу" }).click();
  }
  await checkScan();
  for (const files of [next, original]) {
    site.files = files;
    await context.setOffline(false);
    const newWorker = context.waitForEvent("serviceworker", { timeout: 15000 });
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.ready).update();
    });
    const worker = await newWorker;
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting, null, {
      timeout: 30000,
    });
    assert.equal((await page.evaluate(() => caches.keys())).length, 2);
    await page.close();
    await expect
      .poll(() => worker.evaluate(() => self.serviceWorker.state), { timeout: 10000 })
      .toBe("activated");
    await context.setOffline(true);
    page = await context.newPage();
    await ready();
    await checkScan();
    console.log(files === next ? "Updated" : "Rolled back", "offline PDF, OCR and highlight OK");
  }
}

let browser;
try {
  const web = await serve(unpack("web"));
  const catalog = await serve(unpack("storybook"));
  browser = await chromium.launch({ args: ["--ignore-certificate-errors-spki-list=" + pin] });
  const context = await browser.newContext();
  const errors = [];
  context.on("request", (r) => {
    if (
      /^https?:/.test(r.url()) &&
      (![web, catalog].some((s) => r.url().startsWith(s.url)) || r.method() !== "GET")
    )
      errors.push(r.url());
  });
  context.on("weberror", (e) => errors.push(e.error().message));
  context.on("console", (m) => {
    if (/content security policy/i.test(m.text())) errors.push(m.text());
  });
  const client = await browser.newContext({ ignoreHTTPSErrors: true });
  await probe(client.request, web, [
    "",
    "sw.js",
    "resources.json",
    "app.webmanifest",
    "pdf/build/pdf.worker.min.mjs",
    "example.pdf",
    "rental.pdf",
    "receipt.pdf",
    "september.pdf",
    "october.pdf",
    ...[...web.files.keys()]
      .filter((k) => k.endsWith(".gz") || k.endsWith(".wasm") || k.startsWith("/assets/"))
      .map((k) => k.slice(1)),
  ]);
  await probe(client.request, catalog, ["", "iframe.html", "index.json"]);
  await client.close();
  const page = await context.newPage();
  await page.goto(catalog.url + "?path=/story/сценарии-контекст-web--welcome");
  const heading = page.frameLocator("#storybook-preview-iframe").locator("#storybook-root");
  await expect(heading).toContainText("Найдите ответ", { timeout: 15000 });
  await page.reload();
  await expect(heading).toContainText("Найдите ответ", { timeout: 15000 });
  await page.close();
  await rehearse(context, web);
  assert.deepEqual(errors, []);
  console.log("HTTPS, MIME, compression, caches, headers and Storybook OK");
} finally {
  await browser?.close();
  for (const server of servers) {
    server.close();
    server.closeAllConnections();
  }
}
