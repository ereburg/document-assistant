import { test, expect } from "@playwright/test";
import { makeScan } from "../e2e/scan";

declare global {
  interface Window {
    sample: { lcp: number; cls: number; commits: number; start: number; first: number; end: number };
  }
}
test("login, streamed answer with history, PDF citation and OCR page", async ({ page, context }) => {
  const scan = await context.newPage();
  const buffer = await makeScan(scan);
  await scan.close();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  let bytes = 0;
  cdp.on("Network.loadingFinished", (e) => {
    bytes += e.encodedDataLength;
  });
  await page.addInitScript(() => {
    const sample = (window.sample = { lcp: 0, cls: 0, commits: 0, start: 0, first: 0, end: 0 });
    Object.assign(window, {
      __REACT_DEVTOOLS_GLOBAL_HOOK__: {
        supportsFiber: true,
        inject: () => 1,
        onCommitFiberRoot: () => sample.commits++,
        onCommitFiberUnmount: () => {},
        onPostCommitFiberRoot: () => {},
      },
    });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) sample.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    // No session gaps in the login sample.
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        hadRecentInput: boolean;
        value: number;
      })[])
        if (!entry.hadRecentInput) sample.cls += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/login");
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  await button("Открыть пример").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const login = await page.evaluate(() => window.sample);
  expect(login.lcp).toBeGreaterThan(0);
  const loginBytes = bytes;
  const t = Date.now();
  await button("Открыть пример").click();
  await expect(page.locator(".quote-card").first()).toContainText("214");
  const input = page.getByRole("textbox", { name: "Вопрос по документам" });
  await input.waitFor({ timeout: 15000 });
  const loginMs = Date.now() - t;
  const session = (await context.cookies()).find((c) => c.name.endsWith("session_token"));
  expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  const upload = await page.request.post("/api/documents", {
    multipart: { file: { name: "Памятка.pdf", mimeType: "application/pdf", buffer } },
  });
  expect(upload.status()).toBe(201);
  const { id } = await upload.json();
  const url = "/api/documents/" + id;
  await expect
    .poll(async () => (await (await page.request.get(url)).json()).document.status, { timeout: 25000 })
    .toBe("ready");
  const detail = await (await page.request.get(url)).json();
  const chunk = detail.chunks.find((item: { page: number }) => item.page === 2);
  const source = {
    documentId: id,
    documentTitle: "Памятка.pdf",
    chunkId: chunk.id,
    content: chunk.content,
    page: 2,
    n: 1,
    score: 1,
    flagged: false,
  };
  await page.route("**/api/chats/bench", (route) =>
    route.fulfill({
      json: {
        id: "bench",
        space: "personal",
        title: "Памятка",
        messages: Array.from({ length: 28 }, (_, i) => ({
          id: String(i),
          role: i % 2 ? "assistant" : "user",
          parts: [{ type: "text", text: "История диалога. ".repeat(20) }],
        })),
      },
    }),
  );
  await page.evaluate(() => sessionStorage.setItem("da-active-conversation", "bench"));
  await page.goto("/chat");
  await page.getByRole("heading", { name: "Памятка", exact: true }).waitFor();
  await page.evaluate((source) => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      if (!String(input).endsWith("/api/chat")) return original(input, init);
      const s = window.sample;
      s.start = performance.now();
      s.commits = 0;
      return new Response(
        new ReadableStream({
          async start(controller) {
            const send = (event: unknown) =>
              controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(event) + "\n\n"));
            send({ type: "data-citations", data: [source] });
            send({ type: "start" });
            send({ type: "text-start", id: "a" });
            for (let i = 0; i < 60; i++) {
              await new Promise((resolve) => setTimeout(resolve, 20));
              if (!i) s.first = performance.now();
              send({
                type: "text-delta",
                id: "a",
                delta: i === 59 ? "Запись открыта до 20:00 [1]." : "Пояснение по документу. ",
              });
            }
            send({ type: "text-end", id: "a" });
            send({ type: "finish" });
            controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
            controller.close();
            s.end = performance.now();
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    };
  }, source);
  await input.fill("До которого часа открыта запись?");
  await input.press("Enter");
  const citation = button(/Источник \[1\]/);
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label^="Источник [1]"]') &&
      document.querySelector('[aria-label="Спросить"]') !== null,
  );
  const frame = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now()))),
        ),
    );
  const finished = await frame();
  const stream = await page.evaluate(() => window.sample);
  expect(stream.commits).toBeGreaterThan(0);
  expect(stream.commits).toBeLessThanOrEqual(90);
  expect(login.cls).toBeLessThan(0.1);
  const pdfStart = bytes;
  const open = Date.now();
  await citation.click();

  await page.waitForFunction(() => !!document.querySelector(".ocr-layer mark"));
  await frame();
  const openMs = Date.now() - open;
  await button("Назад по документу").click();
  await page.locator('[aria-label="Страница PDF 1"] canvas').waitFor();
  const turn = Date.now();
  await button("Вперёд по документу").click();
  await page.waitForFunction(() => !!document.querySelector(".ocr-layer mark"));
  await frame();
  const pageMs = Date.now() - turn;
  const heap = await cdp.send("Runtime.getHeapUsage");
  console.log(
    "UI_METRICS",
    JSON.stringify({
      login,
      loginBytes,
      loginMs,
      firstMs: stream.first - stream.start,
      streamMs: stream.end - stream.start,
      paintMs: finished - stream.end,
      commits: stream.commits,
      openMs,
      pageMs,
      pdfBytes: bytes - pdfStart,
      heapMiB: Math.round(heap.usedSize / 1048576),
    }),
  );
});
