// Limit the whole origin, including requests from the installing service worker.
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import { readdirSync, readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const root = resolve(process.argv[2] ?? ".cache/browser");
const mime = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".webp": "image/webp",
};
const files = new Map();
for (const name of readdirSync(root, { recursive: true, encoding: "utf8", withFileTypes: true })) {
  if (!name.isFile()) continue;
  const path = resolve(name.parentPath, name.name);
  const bytes = readFileSync(path);
  const gzip = /\.(?:m?js|html|json|css|svg|wasm)$/.test(path);
  files.set(path.slice(root.length), { body: gzip ? gzipSync(bytes) : bytes, gzip });
}
const browser = await chromium.launch();
async function run() {
  const queue = [];
  let transferred = 0;
  const requests = [];
  const server = createServer((req, res) => {
    const path = req.url === "/" ? "/index.html" : req.url;
    const asset = files.get(path);
    if (!asset) return res.writeHead(404).end();
    requests.push(path);
    res.setHeader("Content-Type", mime[extname(path)] ?? "application/octet-stream");
    res.setHeader("Content-Length", asset.body.length);
    if (asset.gzip) res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Cache-Control", "public, max-age=3600");
    queue.push({ res, body: asset.body, ready: performance.now() + 80 });
  });
  // 4 Mbit/s shared fairly between active responses, 80 ms to first byte.
  let previous = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    const active = queue.filter((item) => item.ready <= now);
    const budget = Math.floor(((now - previous) * 500) / active.length);
    previous = now;
    for (const item of active) {
      const chunk = item.body.subarray(0, budget);
      item.body = item.body.subarray(chunk.length);
      transferred += chunk.length;
      item.res.write(chunk);
      if (!item.body.length) {
        item.res.end();
        queue.splice(queue.indexOf(item), 1);
      }
    }
  }, 10);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(90000);
    const clock = () => Math.round(performance.now() - start);
    let start = performance.now();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => document.querySelector(".actions") && !document.querySelector("main").inert,
    );
    const screenMs = clock();
    const initialBytes = transferred;
    const ready = page
      .waitForFunction(() => document.querySelector(".status")?.textContent.includes("Доступно офлайн"))
      .then(clock);
    await page.getByRole("button", { name: "Открыть пример", exact: true }).click();
    await page.getByRole("button", { name: "Цитата 1" }).click();
    const citation = () =>
      page.waitForFunction(() =>
        [...document.querySelectorAll(".ocr-layer mark")].some(
          (el) => el.textContent.includes("214") && el.getBoundingClientRect().width > 0,
        ),
      );
    await citation();
    const exampleMs = clock();
    await page.getByRole("button", { name: "Вернуться к ответу" }).click();
    await page.getByRole("button", { name: "Офлайн-режим", exact: true }).click();
    await page.getByRole("button", { name: /^Скачать ·/ }).click();
    const offlineMs = await ready;
    const coldBytes = transferred;
    const counts = {};
    for (const path of requests) counts[path] = (counts[path] ?? 0) + 1;
    await context.setOffline(true);
    start = performance.now();
    await page.reload({ waitUntil: "domcontentloaded" });
    const link = page.getByRole("button", { name: "Цитата 1" });
    await link.waitFor();
    const warmMs = clock();
    await link.click();
    await citation();
    const warmExampleMs = clock();
    await page.getByRole("button", { name: "Назад" }).click();
    const cdp = await context.newCDPSession(page);
    const samples = [];
    const heap = setInterval(async () => {
      const info = await cdp.send("Runtime.getHeapUsage").catch(() => null);
      if (info) samples.push(info.usedSize);
    }, 100);
    start = performance.now();
    try {
      await page.getByLabel("PDF · до").setInputFiles("eval/demo/results.pdf");
      await page.waitForFunction(
        () => document.querySelector("[data-document-scope]")?.textContent === "results.pdf",
      );
    } finally {
      clearInterval(heap);
    }
    const ingestMs = clock();
    console.log(
      JSON.stringify({
        screenMs,
        initialBytes,
        exampleMs,
        offlineMs,
        coldBytes,
        warmMs,
        warmExampleMs,
        ingestMs,
        mainHeapMiB: Math.round(Math.max(...samples) / 1048576),
        requests: requests.length,
        repeated: Object.keys(counts).filter((path) => counts[path] > 1),
      }),
    );
  } finally {
    clearInterval(timer);
    await context.close();
    server.close();
    server.closeAllConnections();
  }
}
try {
  for (let i = 0; i < Number(process.argv[3] ?? 3); i++) await run();
} finally {
  await browser.close();
}
