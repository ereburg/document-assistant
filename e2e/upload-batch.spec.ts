import { expect, test } from "@playwright/test";
import { textPdf } from "../src/server/ingest/text-document";
import { loginAsDemo } from "./login";

function pdf(text: string) {
  return { name: "Памятка.pdf", mimeType: "application/pdf", buffer: Buffer.from(textPdf(text)) };
}

for (const width of [320, 1280]) {
  test("Потерянный ответ второго импорта можно подтвердить без дубля · " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light", reducedMotion: "reduce" });
    await loginAsDemo(page);
    if (width === 320) await page.goto("/documents");
    const keys: string[] = [];
    const ids: string[] = [];
    await page.route("**/api/documents", async (route) => {
      const req = route.request();
      if (req.method() !== "POST") return route.continue();
      keys.push(req.headers()["idempotency-key"]);
      const response = await route.fetch();
      ids.push((await response.json()).id);
      if (keys.length === 2) return route.abort("connectionreset");
      return route.fulfill({ response });
    });
    const first = pdf("Номер кабинета 214.");
    const second = pdf("Номер кабинета 517.");
    await page.locator('input[type="file"]').first().setInputFiles([first, second]);
    const report = page.getByRole("region", { name: "Результаты загрузки" });
    await expect(report).toContainText("Принят");
    const retry = report.getByRole("button", { name: "Повторить загрузку Памятка.pdf · 2" });
    await expect(retry).toBeEnabled();
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[0]).not.toBe(keys[1]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await retry.press("Enter");
    await expect(report).toHaveCount(0);
    await expect(page).toHaveURL(/\/documents$/);
    await expect(page.getByRole("link", { name: "Памятка.pdf", exact: true })).toHaveCount(2);
    expect(keys).toEqual([keys[0], keys[1], keys[1]]);
    expect(ids[0]).not.toBe(ids[1]);
    expect(ids[2]).toBe(ids[1]);
    await page.reload();
    await expect(page.getByRole("link", { name: "Памятка.pdf", exact: true })).toHaveCount(2);
  });
}

test("Повтор привязан к пользователю, имени и байтам файла", async ({ request, playwright, baseURL }) => {
  const second = await playwright.request.newContext({ baseURL });
  try {
    for (const client of [request, second]) expect((await client.post("/api/auth/demo")).ok()).toBe(true);
    const headers = { "Idempotency-Key": crypto.randomUUID() };
    const multipart = { file: pdf("Результаты выдают в кабинете 214.") };
    const upload = await request.post("/api/documents", { headers, multipart });
    expect(upload.status()).toBe(201);
    const { id } = await upload.json();
    const retry = await request.post("/api/documents", { headers, multipart });
    expect(retry.status()).toBe(200);
    expect((await retry.json()).id).toBe(id);
    const other = await second.post("/api/documents", { headers, multipart });
    expect(other.status()).toBe(201);
    expect((await other.json()).id).not.toBe(id);
    for (const file of [
      { ...multipart.file, name: "Другая.pdf" },
      pdf("Результаты выдают в кабинете 517."),
    ]) {
      const changed = await request.post("/api/documents", { headers, multipart: { file } });
      expect(changed.status()).toBe(409);
    }
    expect(
      (
        await second.post("/api/documents", {
          headers: { ...headers, "X-Workspace-Owner": "previous" },
          multipart,
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/documents", { headers: { "Idempotency-Key": "invalid" }, multipart })
      ).status(),
    ).toBe(400);
  } finally {
    await second.dispose();
  }
});
