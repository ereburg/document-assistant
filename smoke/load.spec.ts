import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

test("bounded upload burst, real OCR and daily retry window", async ({ request, page }) => {
  expect((await request.post("/api/auth/demo")).ok()).toBe(true);
  const post = (name: string, buffer: Buffer) =>
    request.post("/api/documents", { multipart: { file: { name, buffer, mimeType: "application/pdf" } } });
  expect((await post("large.pdf", Buffer.alloc(1048577))).status()).toBe(413);
  const bytes = readFileSync("eval/demo/results.pdf");
  const responses = await Promise.all([1, 2].map((n) => post("sample" + n + ".pdf", bytes)));
  // Check the physical PDF page cap before any scan is sent to Tesseract.
  await page.setContent("<style>p+p{break-before:page}</style>" + "<p>scan</p>".repeat(41));
  const tooLong = await post("pages.pdf", await page.pdf());
  expect(tooLong.status()).toBe(201);
  const url = "/api/documents/" + (await tooLong.json()).id;
  const limited = await post("quota.pdf", bytes);
  expect(limited.status()).toBe(429);
  expect(Number(limited.headers()["retry-after"])).toBeGreaterThan(0);
  for (const response of responses) {
    expect(response.status()).toBe(201);
    const { id } = await response.json();
    const detail = async () => (await request.get("/api/documents/" + id)).json();
    await expect.poll(async () => (await detail()).document.status, { timeout: 35000 }).toBe("ready");
    expect((await detail()).ocrPages).toEqual([2]);
    expect((await request.delete("/api/documents/" + id)).ok()).toBe(true);
  }

  await expect
    .poll(async () => (await (await request.get(url)).json()).document, { timeout: 15000 })
    .toMatchObject({ status: "failed", error: expect.stringContaining("40 страниц") });
  expect((await request.delete(url)).ok()).toBe(true);
});
